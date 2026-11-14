import { io } from 'socket.io-client';
import { spawn } from 'node:child_process';

const PORT = 3999;
const server = spawn('npx', ['tsx', 'src/index.ts'], {
  cwd: new URL('..', import.meta.url).pathname,
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'pipe',
});
server.stdout.on('data', (d) => process.stdout.write(`[server] ${d}`));
server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://localhost:${PORT}/`);
      if (res.ok) return;
    } catch {}
    await wait(250);
  }
  throw new Error('server did not start');
}

function connect() {
  return io(`http://localhost:${PORT}`, { path: '/socket.io' });
}

function emit(socket, event, ...args) {
  return new Promise((resolve) => socket.emit(event, ...args, resolve));
}

function nextUpdate(socket) {
  return new Promise((resolve) => socket.once('room:update', resolve));
}

let failures = 0;
function check(name, cond) {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`);
  if (!cond) failures++;
}

try {
  await waitForServer();

  const host = connect();
  const p2 = connect();
  const p3 = connect();
  const p4 = connect();

  // --- scenario 1: dashboard creates room, players join, crew win by tasks ---
  const created = await emit(host, 'host:create');
  check('host:create ok', created.ok);
  const code = created.data?.code;
  check('host token issued', !!created.data?.hostToken);

  const j2 = await emit(p2, 'room:join', code, 'Bob');
  const j3 = await emit(p3, 'room:join', code, 'Carol');
  const j4 = await emit(p4, 'room:join', code, 'Dave');
  check('join ok', j2.ok && j3.ok && j4.ok);
  check('players are not host', !j2.data.you.isHost && !j3.data.you.isHost);

  const badJoin = await emit(connect(), 'room:join', 'ZZZZ', 'X');
  check('bad join rejected', !badJoin.ok && badJoin.error === 'ROOM_NOT_FOUND');

  const playerStart = await emit(p2, 'game:start');
  check('player cannot start game', !playerStart.ok && playerStart.error === 'ONLY_HOST');

  const u2 = nextUpdate(p2);
  const u3 = nextUpdate(p3);
  const u4 = nextUpdate(p4);
  const started = await emit(host, 'game:start');
  check('game:start ok from dashboard', started.ok);
  check('phase playing', started.data?.phase === 'playing');

  const view2 = await u2;
  const view3 = await u3;
  const view4 = await u4;
  const views = { p2: view2, p3: view3, p4: view4 };

  const impostorEntries = Object.entries(views).filter(([, v]) => v.you.role === 'impostor');
  const crewEntries = Object.entries(views).filter(([, v]) => v.you.role === 'crew');
  check('exactly one impostor', impostorEntries.length === 1 && crewEntries.length === 2);

  const impostorSock = { p2, p3, p4 }[impostorEntries[0][0]];
  const crewSockName = crewEntries[0][0];
  const crewSock = { p2, p3, p4 }[crewSockName];

  const crewHack = await emit(crewSock, 'hack:press', '0000');
  check('crew cannot hack remotely', !crewHack.ok && crewHack.error === 'ONLY_IMPOSTOR');
  const impNoWindow = await emit(impostorSock, 'hack:press', '0000');
  check('impostor hack needs open window', !impNoWindow.ok && impNoWindow.error === 'NO_HACK_WINDOW');

  const crewViewP = nextUpdate(crewSock);
  const sabRes = await emit(impostorSock, 'sabotage:trigger', 'alarm');
  check('sabotage alarm ok', sabRes.ok);

  const crewView = await crewViewP;
  check('alarm broadcast', crewView.alarmFixStation !== null);

  const wrongFix = await emit(crewSock, 'sabotage:fix', 'AUL:Z');
  check('wrong fix station rejected', !wrongFix.ok && wrongFix.error === 'WRONG_STATION');
  const fixRes = await emit(crewSock, 'sabotage:fix', `AUL:${crewView.alarmFixStation}`);
  check('alarm fixed by crew player', fixRes.ok);

  const gameoverP = new Promise((resolve) => {
    const handler = (v) => {
      if (v.phase === 'gameover') {
        crewSock.off('room:update', handler);
        resolve(v);
      }
    };
    crewSock.on('room:update', handler);
  });
  for (const [name, view] of Object.entries(views)) {
    if (view.you.role !== 'crew') continue;
    const sock = { p2, p3, p4 }[name];
    for (const task of view.you.tasks) {
      const res = await emit(sock, 'task:complete', task.id, `AUL:${task.stationId}`);
      if (!res.ok) {
        console.log('task error', res.error, task.id, task.stationId);
        failures++;
      }
    }
  }

  const finalView = await Promise.race([gameoverP, wait(3000).then(() => null)]);
  check('crew win after all tasks', !!finalView && finalView.winner === 'crew');

  // --- scenario 2: meeting flow + tag -> ghost -> impostor parity win ---
  const created2 = await emit(host, 'host:create');
  check('host:create #2 ok', created2.ok);
  const code2 = created2.data.code;

  await emit(p2, 'room:join', code2, 'Bob');
  await emit(p3, 'room:join', code2, 'Carol');
  await emit(p4, 'room:join', code2, 'Dave');
  const shortCooldown = await emit(host, 'settings:update', { killCooldownSeconds: 3, enabledSpecials: [] });
  check('kill cooldown setting ok', shortCooldown.ok);
  const s2 = nextUpdate(p2);
  const s3 = nextUpdate(p3);
  const s4 = nextUpdate(p4);
  const started2 = await emit(host, 'game:start');
  check('game:start #2 ok', started2.ok);
  const v2 = await s2;
  const v3 = await s3;
  const v4 = await s4;
  const views2 = { p2: v2, p3: v3, p4: v4 };
  const impEntry2 = Object.entries(views2).find(([, v]) => v.you.role === 'impostor');
  const impSock2 = { p2, p3, p4 }[impEntry2[0]];
  const crewEntry2 = Object.entries(views2).find(([, v]) => v.you.role === 'crew');

  const impView2 = impEntry2[1];
  check('impostor sees hack code and cooldown', !!impView2.you.hackCode && !!impView2.you.tagReadyAt);
  check('next hack window scheduled', !!impView2.nextHackWindowAt);
  const firstCrew = Object.entries(views2).find(([, v]) => v.you.role === 'crew');
  const cooldownTag = await emit(impSock2, 'tag:player', firstCrew[1].you.id);
  check('tag blocked during cooldown', !cooldownTag.ok && cooldownTag.error === 'TAG_COOLDOWN');

  const callRes = await emit(impSock2, 'meeting:call', 'emergency', null);
  check('meeting call ok', callRes.ok && callRes.data.phase === 'meeting');

  const votingP = nextUpdate(impSock2);
  const skipRes = await emit(p2, 'meeting:skipDiscussion');
  check('skip discussion ok', skipRes.ok);
  const votingView = await votingP;
  check('voting phase', votingView.phase === 'voting');

  await emit(p2, 'meeting:vote', null);
  await emit(p3, 'meeting:vote', null);
  const afterVote = await emit(p4, 'meeting:vote', null);
  check('skip vote returns to playing', afterVote.ok && afterVote.data.phase === 'playing');

  const otherCrew = Object.entries(views2).find(([n, v]) => v.you.role === 'crew' && n !== crewEntry2[0]);
  let tagRes = null;
  for (let attempt = 0; attempt < 16; attempt++) {
    tagRes = await emit(impSock2, 'tag:player', otherCrew[1].you.id);
    if (tagRes.ok) break;
    if (tagRes.error !== 'TAG_COOLDOWN') break;
    await wait(500);
  }
  if (!tagRes.ok) console.log('tag error:', tagRes.error);
  const confirmRes = await emit({ p2, p3, p4 }[otherCrew[0]], 'tag:confirm');
  if (!confirmRes.ok) console.log('confirm error:', confirmRes.error);
  check('tag -> ghost -> impostor parity win', confirmRes.ok && confirmRes.data.phase === 'gameover' && confirmRes.data.winner === 'impostor');

  // --- scenario 3: dashboard reattach via host token + player token resume ---
  const created3 = await emit(host, 'host:create');
  check('host:create #3 ok', created3.ok);
  const code3 = created3.data.code;
  const hostToken3 = created3.data.hostToken;

  const j3b = await emit(p2, 'room:join', code3, 'Bob');
  check('join #3 ok', j3b.ok);
  const playerToken = j3b.data.yourToken;
  check('player token issued', !!playerToken);
  await emit(p3, 'room:join', code3, 'Carol');
  await emit(p4, 'room:join', code3, 'Dave');

  const viewOnly = connect();
  const attachedView = await emit(viewOnly, 'host:attach', code3, null);
  check('view-only attach ok', attachedView.ok && attachedView.data.code === code3);
  const viewOnlyStart = await emit(viewOnly, 'game:start');
  check('view-only dashboard cannot start', !viewOnlyStart.ok);
  viewOnly.close();

  host.close();
  await wait(300);

  const host2 = connect();
  const resumedHost = await emit(host2, 'host:attach', code3, hostToken3);
  check('dashboard reattach ok', resumedHost.ok && resumedHost.data.code === code3);
  const startAfterReattach = await emit(host2, 'game:start');
  check('start after dashboard reattach ok', startAfterReattach.ok && startAfterReattach.data.phase === 'playing');

  p2.close();
  await wait(300);

  const p2b = connect();
  const resumed = await emit(p2b, 'room:resume', playerToken);
  check('player resume ok', resumed.ok);
  check('player resume same room', resumed.data.code === code3);

  const badResume = await emit(connect(), 'room:resume', 'bogus');
  check('bad resume rejected', !badResume.ok && badResume.error === 'ROOM_NOT_FOUND');

  host2.close();
  p2b.close();
  p3.close();
  p4.close();
} catch (err) {
  console.error('SMOKE ERROR', err);
  failures++;
} finally {
  server.kill('SIGTERM');
}

setTimeout(() => process.exit(failures === 0 ? 0 : 1), 300);
