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

  const created = await emit(host, 'room:create', 'Host');
  check('room:create ok', created.ok);
  const code = created.data?.code;

  const j2 = await emit(p2, 'room:join', code, 'Bob');
  const j3 = await emit(p3, 'room:join', code, 'Carol');
  check('join ok', j2.ok && j3.ok);

  const badJoin = await emit(connect(), 'room:join', 'ZZZZ', 'X');
  check('bad join rejected', !badJoin.ok && badJoin.error === 'ROOM_NOT_FOUND');

  const u2 = nextUpdate(p2);
  const u3 = nextUpdate(p3);
  const started = await emit(host, 'game:start');
  check('game:start ok', started.ok);
  check('phase playing', started.data?.phase === 'playing');

  const view2 = await u2;
  const view3 = await u3;
  const views = { host: started.data, p2: view2, p3: view3 };

  const impostorEntries = Object.entries(views).filter(([, v]) => v.you.role === 'impostor');
  const crewEntries = Object.entries(views).filter(([, v]) => v.you.role === 'crew');
  check('exactly one impostor', impostorEntries.length === 1 && crewEntries.length === 2);

  const impostorSock = { host, p2, p3 }[impostorEntries[0][0]];
  const crewViewP = nextUpdate(host);
  const sabRes = await emit(impostorSock, 'sabotage:trigger', 'alarm');
  check('sabotage alarm ok', sabRes.ok);

  const crewView = await crewViewP;
  check('alarm broadcast', crewView.alarmFixStation !== null);

  const wrongFix = await emit(host, 'sabotage:fix', 'AUL:Z');
  check('wrong fix station rejected', !wrongFix.ok && wrongFix.error === 'WRONG_STATION');
  const fixRes = await emit(host, 'sabotage:fix', `AUL:${crewView.alarmFixStation}`);
  check('alarm fixed', fixRes.ok);

  const gameoverP = new Promise((resolve) => {
    const handler = (v) => {
      if (v.phase === 'gameover') {
        host.off('room:update', handler);
        resolve(v);
      }
    };
    host.on('room:update', handler);
  });
  for (const [name, view] of Object.entries(views)) {
    if (view.you.role !== 'crew') continue;
    const sock = { host, p2, p3 }[name];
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
  const created2 = await emit(host, 'room:create', 'Host');
  check('room:create #2 ok', created2.ok);
  const code2 = created2.data.code;

  const a = nextUpdate(p2);
  const b = nextUpdate(p3);
  await emit(p2, 'room:join', code2, 'Bob');
  await emit(p3, 'room:join', code2, 'Carol');
  const s2 = nextUpdate(p2);
  const s3 = nextUpdate(p3);
  const started2 = await emit(host, 'game:start');
  const v2 = await s2;
  const v3 = await s3;
  const views2 = { host: started2.data, p2: v2, p3: v3 };
  void a; void b;
  const impEntry2 = Object.entries(views2).find(([, v]) => v.you.role === 'impostor');
  const impSock2 = { host, p2, p3 }[impEntry2[0]];
  const crewEntry2 = Object.entries(views2).find(([, v]) => v.you.role === 'crew');

  const callRes = await emit(impSock2, 'meeting:call', 'emergency');
  check('meeting call ok', callRes.ok && callRes.data.phase === 'meeting');

  const votingP = nextUpdate(impSock2);
  await emit(host, 'meeting:skipDiscussion');
  const votingView = await votingP;
  check('voting phase', votingView.phase === 'voting');

  await emit(host, 'meeting:vote', null);
  await emit(p2, 'meeting:vote', null);
  const afterVote = await emit(p3, 'meeting:vote', null);
  check('skip vote returns to playing', afterVote.ok && afterVote.data.phase === 'playing');

  const otherCrew = Object.entries(views2).find(([n, v]) => v.you.role === 'crew' && n !== crewEntry2[0]);
  await emit(impSock2, 'tag:player', otherCrew[1].you.id);
  const confirmRes = await emit(otherCrew[0] === 'p2' ? p2 : p3, 'tag:confirm');
  check('tag -> ghost -> impostor parity win', confirmRes.ok && confirmRes.data.phase === 'gameover' && confirmRes.data.winner === 'impostor');

  // --- scenario 3: resume with token after reconnect ---
  const created3 = await emit(host, 'room:create', 'Host');
  check('room:create #3 ok', created3.ok);
  const token3 = created3.data.yourToken;
  check('token issued', !!token3);
  await emit(p2, 'room:join', created3.data.code, 'Bob');

  host.close();
  await wait(300);

  const host2 = connect();
  const resumed = await emit(host2, 'room:resume', token3);
  check('resume ok', resumed.ok);
  check('resume is host again', resumed.data.you.id === resumed.data.hostId);
  check('resume same room', resumed.data.code === created3.data.code);

  const badResume = await emit(connect(), 'room:resume', 'bogus');
  check('bad resume rejected', !badResume.ok && badResume.error === 'ROOM_NOT_FOUND');

  host2.close();
  p2.close();
  p3.close();
} catch (err) {
  console.error('SMOKE ERROR', err);
  failures++;
} finally {
  server.kill('SIGTERM');
}

setTimeout(() => process.exit(failures === 0 ? 0 : 1), 300);
