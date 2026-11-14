import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { Server } from 'socket.io';
import { DEFAULT_SETTINGS, HEARTBEAT_TIMEOUT_MS, LOBBY_KICK_MS, STATIONS, stationCode, stationLabel } from '@aul/shared';
import { TASK_PACK } from '@aul/shared/tasks';
import { GAME_CLOSE_MS, GameManager, Room } from '../src/game.js';

const io = { to: () => ({ emit: () => {} }) } as unknown as Server;

const openRooms: Room[] = [];
const track = <T extends Room>(room: T): T => {
  openRooms.push(room);
  return room;
};
after(() => {
  for (const room of openRooms) room.close();
});

function makeRoom(playerCount: number, overrides: Partial<typeof DEFAULT_SETTINGS> = {}): Room {
  const room = track(new Room(io, 'TEST'));
  for (let i = 0; i < playerCount; i++) room.addPlayer(`p${i}`, `Player${i}`, false);
  room.hostId = 'p0';
  room.settings = { ...DEFAULT_SETTINGS, killCooldownSeconds: 0, coopTasks: 0, commonTasks: 0, ...overrides };
  return room;
}

function crewOf(room: Room) {
  return room.players.filter((p) => p.role === 'crew');
}

function impostorOf(room: Room) {
  return room.players.find((p) => p.role === 'impostor')!;
}

test('start assigns the configured number of impostors and deals tasks to crew only', () => {
  const room = makeRoom(7, { impostorCount: 2, tasksPerCrew: 3 });
  room.start();
  assert.equal(room.players.filter((p) => p.role === 'impostor').length, 2);
  const crew = crewOf(room);
  assert.equal(crew.length, 5);
  const real = room.tasks.filter((t) => !t.fake);
  assert.equal(real.length, 15);
  assert.ok(real.every((t) => crew.some((c) => c.id === t.assignedTo)));
});

test('task completion requires a code from this room and the correct station', () => {
  const room = makeRoom(3);
  room.start();
  const crew = crewOf(room)[0];
  const task = room.tasks.find((t) => t.assignedTo === crew.id)!;

  assert.throws(() => room.completeTask(crew.id, task.id, 'AUL:OTHER:A'), /WRONG_ROOM_CODE/);
  const wrongStation = 'ABCDEFGH'.split('').find((s) => s !== task.stationId)!;
  assert.throws(() => room.completeTask(crew.id, task.id, stationCode(wrongStation)), /WRONG_STATION/);
  assert.throws(() => room.completeTask('pX', task.id, stationCode(task.stationId)), /NOT_YOUR_TASK/);

  room.completeTask(crew.id, task.id, `AUL:TEST:${task.stationId}`);
  assert.ok(task.done, 'legacy room-bound codes are still accepted');
  assert.throws(() => room.completeTask(crew.id, task.id, stationCode(task.stationId)), /ALREADY_DONE/);
});

test('crew wins when all tasks are completed', () => {
  const room = makeRoom(3, { tasksPerCrew: 2 });
  room.start();
  for (const crew of crewOf(room)) {
    for (const task of room.tasks.filter((t) => t.assignedTo === crew.id)) {
      room.completeTask(crew.id, task.id, stationCode(task.stationId));
    }
  }
  assert.equal(room.phase, 'gameover');
  assert.equal(room.winner, 'crew');
  assert.equal(room.winReason, 'tasks');
});

test('majority vote ejects the impostor and crew wins', () => {
  const room = makeRoom(5);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);

  room.callMeeting(crew[0].id, 'emergency');
  room.skipDiscussion(crew[0].id);
  for (const c of crew) room.castVote(c.id, impostor.id);
  room.castVote(impostor.id, crew[0].id);

  assert.equal(room.phase, 'gameover');
  assert.equal(room.winner, 'crew');
  assert.equal(room.winReason, 'ejected');
  assert.ok(impostor.ghost);
});

test('tied or skipped vote ejects nobody and returns to playing', () => {
  const room = makeRoom(3);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);

  room.callMeeting(crew[0].id, 'emergency');
  room.skipDiscussion(crew[0].id);
  room.castVote(impostor.id, crew[0].id);
  room.castVote(crew[0].id, impostor.id);
  room.castVote(crew[1].id, null);

  assert.equal(room.phase, 'playing');
  assert.equal(room.voteResult?.ejected, null);
  assert.ok(room.players.every((p) => !p.ghost));
});

test('ghosts cannot vote', () => {
  const room = makeRoom(3);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);

  room.tagImpostorAction(impostor.id, crew[0].id);
  room.confirmTag(crew[0].id);
  assert.ok(crew[0].ghost);
  assert.throws(() => room.castVote(crew[0].id, impostor.id), /GHOST_CANNOT_VOTE/);
});

test('tagging down to parity makes impostors win immediately', () => {
  const room = makeRoom(3);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);

  room.tagImpostorAction(impostor.id, crew[0].id);
  room.confirmTag(crew[0].id);

  assert.equal(room.phase, 'gameover');
  assert.equal(room.winner, 'impostor');
  assert.equal(room.winReason, 'impostors_equal');
});

test('the impostor has a kill cooldown between tags', () => {
  const room = makeRoom(5, { killCooldownSeconds: 30 });
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);

  assert.throws(() => room.tagImpostorAction(impostor.id, crew[0].id), /TAG_COOLDOWN/, 'cooldown active at game start');
  assert.ok(room.view(impostor.id).you.tagReadyAt! > Date.now(), 'cooldown exposed to the impostor view');

  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  room.tagImpostorAction(impostor.id, crew[0].id);
  assert.ok(room.tagReadyAt.get(impostor.id)! > Date.now(), 'cooldown restarts after a tag');
  assert.throws(() => room.tagImpostorAction(impostor.id, crew[1].id), /TAG_COOLDOWN/);

  room.confirmTag(crew[0].id);
  assert.ok(crew[0].ghost);
});

test('a tag that does not reach parity triggers a tag meeting', () => {
  const room = makeRoom(5);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);

  room.tagImpostorAction(impostor.id, crew[0].id);
  room.confirmTag(crew[0].id);

  assert.equal(room.phase, 'meeting');
  assert.equal(room.meetingReason, 'tag');
  assert.ok(crew[0].ghost);
});

test('session timer expiry while playing makes impostors win', async () => {
  const room = makeRoom(3, { sessionSeconds: 1 });
  room.start();
  assert.equal(room.phase, 'playing');
  await new Promise((r) => setTimeout(r, 1400));
  assert.equal(room.phase, 'gameover');
  assert.equal(room.winner, 'impostor');
  assert.equal(room.winReason, 'timer');
});

test('session expiring during a meeting still ends the game after the vote resolves', async () => {
  const room = makeRoom(3, { sessionSeconds: 1, discussionSeconds: 1, votingSeconds: 60 });
  room.start();
  room.callMeeting('p0', 'emergency');
  room.skipDiscussion('p0');
  assert.equal(room.phase, 'voting');
  await new Promise((r) => setTimeout(r, 1300));
  room.castVote('p0', null);
  room.castVote('p1', null);
  room.castVote('p2', null);
  assert.equal(room.phase, 'gameover');
  assert.equal(room.winner, 'impostor');
  assert.equal(room.winReason, 'timer');
});

test('a disconnected player can reattach with their name and keeps role; no player is host', () => {
  const room = makeRoom(4);
  room.start();
  const impostor = impostorOf(room);
  room.removePlayer(impostor.id);
  assert.ok(!impostor.connected);

  room.reattach(impostor.name, 'new-socket');
  assert.equal(impostor.id, 'new-socket');
  assert.ok(impostor.connected);
  assert.equal(impostor.role, 'impostor');

  assert.ok(room.players.every((p) => !p.isHost));
  const crewPlayer = room.players.find((p) => p.role === 'crew')!;
  room.removePlayer(crewPlayer.id);
  room.reattach(crewPlayer.name, 'crew-new');
  assert.equal(room.hostId, 'p0');

  assert.throws(() => room.reattach('Nobody', 'x'), /PLAYER_NOT_FOUND/);
});

test('a player can resume with their token after disconnecting', () => {
  const room = makeRoom(3);
  room.start();
  const impostor = impostorOf(room);
  const token = room.tokenFor(impostor.id);
  assert.ok(token);

  room.removePlayer(impostor.id);
  assert.ok(!impostor.connected);

  const resumed = room.resumeByToken(token!, 'new-socket');
  assert.ok(resumed);
  assert.equal(impostor.id, 'new-socket');
  assert.ok(impostor.connected);
  assert.equal(impostor.role, 'impostor');
  assert.equal(room.tokenFor('new-socket'), token);

  assert.equal(room.resumeByToken('bogus-token', 'x'), null);
});

test('view exposes only your own token to you', () => {
  const room = makeRoom(2);
  const t0 = room.tokenFor('p0');
  const t1 = room.tokenFor('p1');
  assert.ok(t0 && t1 && t0 !== t1);
  assert.equal(room.view('p0').yourToken, t0);
  assert.equal(room.view('p1').yourToken, t1);
});

test('only the host can change settings and only in the lobby', () => {
  const room = makeRoom(3);
  assert.throws(() => room.updateSettings('p1', { tasksPerCrew: 9 }), /ONLY_HOST/);
  room.updateSettings('p0', { tasksPerCrew: 9 });
  assert.equal(room.settings.tasksPerCrew, 9);
  room.start();
  assert.throws(() => room.updateSettings('p0', { tasksPerCrew: 2 }), /ONLY_IN_LOBBY/);
});

test('sabotage is impostor-only and locking blocks task completion temporarily', () => {
  const room = makeRoom(3);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room)[0];

  assert.throws(() => room.sabotage('lock', crew.id), /ONLY_IMPOSTOR/);
  room.sabotage('lock', impostor.id);
  const locked = room.tasks.find((t) => t.lockedUntil && t.lockedUntil > Date.now());
  assert.ok(locked, 'sabotage should lock one open task');
  assert.throws(
    () => room.completeTask(locked.assignedTo!, locked.id, stationCode(locked.stationId)),
    /TASK_LOCKED/,
  );
});

test('jester has no tasks and wins when voted out', () => {
  const room = makeRoom(5, { enabledSpecials: ['jester'] });
  room.start();
  const jester = room.players.find((p) => p.role === 'jester');
  assert.ok(jester, 'jester should be assigned');
  assert.ok(
    room.tasks.filter((t) => t.assignedTo === jester!.id).every((t) => t.fake),
    'jester gets only fake tasks',
  );

  room.callMeeting(crewOf(room)[0].id, 'emergency');
  room.skipDiscussion(crewOf(room)[0].id);
  for (const p of room.players.filter((x) => !x.ghost)) room.castVote(p.id, jester!.id);

  assert.equal(room.phase, 'gameover');
  assert.equal(room.winner, 'jester');
  assert.equal(room.winReason, 'jester_voted');
});

test('doctor shield blocks one tag and is cleared afterwards', () => {
  const events: Array<{ to: string; event: string }> = [];
  const recordingIo = {
    to: (target: string) => ({
      emit: (event: string) => {
        events.push({ to: target, event });
      },
    }),
  } as unknown as Server;
  const room = track(new Room(recordingIo, 'TEST'));
  for (let i = 0; i < 4; i++) room.addPlayer(`p${i}`, `Player${i}`, i === 0);
  room.settings = { ...DEFAULT_SETTINGS, killCooldownSeconds: 0, enabledSpecials: ['doctor'] };
  room.start();

  const impostor = impostorOf(room);
  const doctor = room.players.find((p) => p.special === 'doctor')!;
  const victim = room.players.find((p) => p.role === 'crew' && p.special === null)!;

  room.shield(doctor.id, victim.id);
  assert.throws(() => room.shield(doctor.id, victim.id), /SHIELD_USED/);

  room.tagImpostorAction(impostor.id, victim.id);
  assert.ok(!victim.ghost, 'shielded player must survive the tag');
  assert.ok(events.some((e) => e.to === impostor.id && e.event === 'tag:blocked'));
  assert.ok(!events.some((e) => e.event === 'tagged:you'));
  assert.equal(room.shieldTargetId, null, 'shield is consumed');

  room.tagImpostorAction(impostor.id, victim.id);
  assert.ok(events.some((e) => e.to === victim.id && e.event === 'tagged:you'));

  assert.throws(() => room.shield(impostor.id, victim.id), /NOT_DOCTOR/);
});

test('sheriff shooting the impostor wins the game for the crew', () => {
  const room = makeRoom(5, { enabledSpecials: ['sheriff'] });
  room.start();
  const sheriff = room.players.find((p) => p.special === 'sheriff')!;

  room.sheriffShoot(sheriff.id, impostorOf(room).id);

  assert.equal(room.phase, 'gameover');
  assert.equal(room.winner, 'crew');
  assert.equal(room.winReason, 'shot');
  assert.ok(impostorOf(room).ghost);
});

test('sheriff shooting an innocent becomes a ghost and triggers a tag meeting', () => {
  const room = makeRoom(5, { enabledSpecials: ['sheriff'] });
  room.start();
  const sheriff = room.players.find((p) => p.special === 'sheriff')!;
  const innocent = room.players.find((p) => p.role === 'crew' && p.special === null)!;

  room.sheriffShoot(sheriff.id, innocent.id);

  assert.ok(sheriff.ghost, 'sheriff ghosts after shooting an innocent');
  assert.ok(!innocent.ghost);
  assert.equal(room.phase, 'meeting');
  assert.equal(room.meetingReason, 'tag');
  assert.throws(() => room.sheriffShoot(sheriff.id, impostorOf(room).id), /NOT_SHERIFF/);
});

test('custom tasks are validated and mixed into the dealt tasks', () => {
  const room = makeRoom(4, { tasksPerCrew: 2 });
  room.updateSettings('p0', { customTasks: ['  Water the plants  ', '', 'x'.repeat(100), '   '] });
  assert.deepEqual(room.settings.customTasks, ['Water the plants', 'x'.repeat(80)]);

  room.updateSettings('p0', { customTasks: Array.from({ length: 30 }, (_, i) => `task-${i}`) });
  assert.equal(room.settings.customTasks.length, 20);

  room.start();
  const texts = room.tasks.map((t) => t.text.en);
  assert.ok(texts.some((x) => x.startsWith('task-')), 'custom tasks should be dealt to players');
  assert.ok(texts.some((x) => !x.startsWith('task-')), 'pack tasks are still in the pool');
  assert.throws(() => room.updateSettings('p1', { customTasks: ['nope'] }), /ONLY_HOST/);
});

test('alarm sabotage blocks tasks until someone scans the fix station', () => {
  const room = makeRoom(4);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room)[0];
  const task = room.tasks.find((t) => t.assignedTo === crew.id)!;

  room.sabotage('alarm', impostor.id);
  assert.ok(room.alarmFixStation, 'alarm has a fix station');
  room.sabotageReadyAt = 0;
  assert.throws(() => room.sabotage('alarm', impostor.id), /ALARM_ACTIVE/, 'no double alarm');
  assert.throws(() => room.completeTask(crew.id, task.id, stationCode(task.stationId)), /ALARM_ACTIVE/);

  const wrong = STATIONS.map((x) => x.id).find((x) => x !== room.alarmFixStation)!;
  assert.throws(() => room.fixAlarm(crew.id, stationCode(wrong)), /WRONG_STATION/);
  assert.throws(() => room.fixAlarm(crew.id, `AUL:OTHER:${room.alarmFixStation}`), /WRONG_ROOM_CODE/);

  room.fixAlarm(crew.id, stationCode(room.alarmFixStation!));
  assert.equal(room.alarmFixStation, null);
  assert.throws(() => room.fixAlarm(crew.id, stationCode(room.alarmFixStation ?? 'A')), /NO_ALARM/);

  room.completeTask(crew.id, task.id, stationCode(task.stationId));
  assert.ok(task.done, 'tasks work again after the fix');
});

test('host can return the finished game to the lobby', () => {
  const room = makeRoom(3, { tasksPerCrew: 2 });
  room.start();
  for (const crew of crewOf(room)) {
    for (const task of room.tasks.filter((t) => t.assignedTo === crew.id)) {
      room.completeTask(crew.id, task.id, stationCode(task.stationId));
    }
  }
  assert.equal(room.phase, 'gameover');

  assert.throws(() => room.backToLobby('p1'), /ONLY_HOST/);
  room.backToLobby('p0');

  assert.equal(room.phase, 'lobby');
  assert.equal(room.winner, null);
  assert.equal(room.winReason, null);
  assert.equal(room.tasks.length, 0);
  assert.ok(room.players.every((p) => p.role === null && p.special === null && !p.ghost));

  room.start();
  assert.equal(room.phase, 'playing');
  assert.ok(room.players.every((p) => p.role !== null), 'a new game can start from the lobby');
});

test('laptop hack blocks tasks until a crew member fixes it', () => {
  const room = makeRoom(4);
  room.start();
  const crew = crewOf(room)[0];
  const task = room.tasks.find((t) => t.assignedTo === crew.id)!;

  assert.throws(() => room.pressHack('0000'), /NO_HACK_WINDOW/, 'no hack outside a window');
  room.hackWindowUntil = Date.now() + 10000;
  assert.throws(() => room.pressHack('0000'), /WRONG_HACK_CODE/);
  assert.ok(/^[0-9]{4}$/.test(room.hackCode), 'impostor gets a 4-digit code');

  room.pressHack(room.hackCode);
  assert.equal(room.hackWindowUntil, null);
  assert.ok(room.hackUntil && room.hackUntil > Date.now(), 'hack is active');
  assert.throws(() => room.completeTask(crew.id, task.id, stationCode(task.stationId)), /HACK_ACTIVE/);

  assert.throws(() => room.fixHack('pX'), /NOT_CREW/);
  room.fixHack(crew.id);
  assert.equal(room.hackUntil, null);
  room.completeTask(crew.id, task.id, stationCode(task.stationId));
  assert.ok(task.done, 'tasks work again after the hack is repelled');
});

test('the host dashboard can repel a hack via fixHackByHost', () => {
  const room = makeRoom(3);
  room.start();
  room.hackWindowUntil = Date.now() + 10000;
  room.pressHack(room.hackCode);
  assert.ok(room.hackUntil && room.hackUntil > Date.now());

  room.fixHackByHost();
  assert.equal(room.hackUntil, null);
  assert.throws(() => room.fixHackByHost(), /NO_HACK/);
});

test('impostor and jester get fake tasks that never count toward progress', () => {
  const room = makeRoom(5, { enabledSpecials: ['jester'], tasksPerCrew: 2 });
  room.start();
  const impostor = impostorOf(room);
  const jester = room.players.find((p) => p.role === 'jester')!;
  const fakes = room.tasks.filter((t) => t.fake);
  assert.equal(fakes.length, 4, 'tasksPerCrew fake tasks per faker');
  assert.ok(fakes.every((t) => [impostor.id, jester.id].includes(t.assignedTo!)));

  const fake = fakes.find((t) => t.assignedTo === impostor.id)!;
  room.completeTask(impostor.id, fake.id, stationCode(fake.stationId));
  assert.ok(fake.done, 'fake tasks can be scanned to keep up appearances');
  assert.equal(room.view(impostor.id).taskProgress.total, 6, 'progress counts only real tasks');
});

test('a player who was never tagged cannot confirm themselves as ghost', () => {
  const room = makeRoom(3);
  room.start();
  const crew = crewOf(room)[0];
  assert.throws(() => room.confirmTag(crew.id), /NOT_TAGGED/);
  assert.ok(!crew.ghost);

  const impostor = impostorOf(room);
  room.tagImpostorAction(impostor.id, crew.id);
  room.confirmTag(crew.id);
  assert.ok(crew.ghost, 'a genuinely tagged player can still confirm');
});

test('coop tasks need both partners to scan the same station', () => {
  const room = makeRoom(4, { coopTasks: 1 });
  room.start();
  const coop = room.tasks.find((t) => t.coop);
  assert.ok(coop, 'a coop task was created');
  assert.ok(coop.partnerId, 'the coop task has a partner');
  const a = room.players.find((p) => p.id === coop.assignedTo)!;
  const b = room.players.find((p) => p.id === coop.partnerId)!;
  const code = stationCode(coop.stationId);
  assert.ok(room.view(b.id).you.tasks.some((t) => t.id === coop.id), 'the partner sees the task');
  room.completeTask(a.id, coop.id, code);
  assert.ok(!coop.done, 'one scan is not enough');
  assert.deepEqual(coop.scannedBy, [a.id]);
  room.completeTask(b.id, coop.id, code);
  assert.ok(coop.done, 'both scans complete the task');
  assert.throws(() => room.completeTask(a.id, coop.id, code), /ALREADY_DONE/);
  const outsider = crewOf(room).find((p) => p.id !== a.id && p.id !== b.id);
  if (outsider) assert.throws(() => room.completeTask(outsider.id, coop.id, code), /NOT_YOUR_TASK/, 'a third player is not part of the coop task');
  const impostor = impostorOf(room);
  assert.throws(() => room.completeTask(impostor.id, coop.id, code), /NOT_YOUR_TASK/, 'the impostor is not part of the coop task');
});

test('the impostor sees other impostors but not jester, doctor or sheriff', () => {
  const room = makeRoom(6, { enabledSpecials: ['jester', 'doctor', 'sheriff'] });
  room.start();
  const impostor = impostorOf(room);
  const jester = room.players.find((p) => p.role === 'jester')!;
  const doctor = room.players.find((p) => p.special === 'doctor')!;
  const sheriff = room.players.find((p) => p.special === 'sheriff')!;
  const view = room.view(impostor.id);
  const shown = new Map(view.players.map((p) => [p.id, p.role]));
  assert.equal(shown.get(jester.id), null, 'the jester stays hidden');
  assert.equal(shown.get(doctor.id), null, 'the doctor stays hidden');
  assert.equal(shown.get(sheriff.id), null, 'the sheriff stays hidden');
  assert.equal(shown.get(impostor.id), 'impostor');
  const crewView = room.view(crewOf(room)[0].id);
  const crewShown = new Map(crewView.players.map((p) => [p.id, p.role]));
  assert.equal(crewShown.get(impostor.id), null, 'crew cannot see the impostor');
});

test('sheriff shooting one of two impostors starts a meeting instead of winning', () => {
  const room = makeRoom(7, { enabledSpecials: ['sheriff'], impostorCount: 2 });
  room.start();
  const sheriff = room.players.find((p) => p.special === 'sheriff')!;
  const impostors = room.players.filter((p) => p.role === 'impostor');
  assert.equal(impostors.length, 2);
  room.sheriffShoot(sheriff.id, impostors[0].id);
  assert.ok(impostors[0].ghost);
  assert.equal(room.winner, null, 'the game continues with one impostor left');
  assert.equal(room.phase, 'meeting');
  assert.equal(room.meetingReason, 'shot');
});

test('coopTasks can be set back to zero and is capped', () => {
  const room = makeRoom(3);
  room.updateSettings(room.hostId, { coopTasks: 2 });
  assert.equal(room.settings.coopTasks, 2);
  room.updateSettings(room.hostId, { coopTasks: 0 });
  assert.equal(room.settings.coopTasks, 0);
  room.updateSettings(room.hostId, { coopTasks: 99 });
  assert.equal(room.settings.coopTasks, 3, 'coopTasks is capped');
  room.updateSettings(room.hostId, { tasksPerCrew: 1000 });
  assert.equal(room.settings.tasksPerCrew, 10, 'tasksPerCrew is capped');
});

test('a coop task is re-paired with a connected crewmate when a partner disconnects', () => {
  const room = makeRoom(4, { coopTasks: 1 });
  room.start();
  const coop = room.tasks.find((t) => t.coop)!;
  const a = room.players.find((p) => p.id === coop.assignedTo)!;
  const b = room.players.find((p) => p.id === coop.partnerId)!;
  const third = crewOf(room).find((p) => p.id !== a.id && p.id !== b.id)!;
  b.connected = false;
  b.disconnectedAt = Date.now() - 61000;
  room.reassignOrphanTasks();
  assert.equal(coop.partnerId, third.id, 'the task is re-paired');
  const code = stationCode(coop.stationId);
  room.completeTask(a.id, coop.id, code);
  room.completeTask(third.id, coop.id, code);
  assert.ok(coop.done, 'the new pair can complete the task');
});

test('a coop task becomes solo when no other crewmate is available', () => {
  const room = makeRoom(3, { coopTasks: 1 });
  room.start();
  const coop = room.tasks.find((t) => t.coop)!;
  const a = room.players.find((p) => p.id === coop.assignedTo)!;
  const b = room.players.find((p) => p.id === coop.partnerId)!;
  b.connected = false;
  b.disconnectedAt = Date.now() - 61000;
  room.reassignOrphanTasks();
  assert.ok(!coop.coop, 'the task was converted to solo');
  const code = stationCode(coop.stationId);
  room.completeTask(a.id, coop.id, code);
  assert.ok(coop.done, 'the remaining player can complete it alone');
});

test('tasks are assigned to their fixed station matching the printed QR sheet', () => {
  const room = makeRoom(4);
  room.start();
  for (const task of room.tasks.filter((t) => !t.fake && !t.coop)) {
    const idx = TASK_PACK.findIndex((tpl) => tpl.text.en === task.text.en);
    assert.ok(idx >= 0, 'task text comes from the pack');
    assert.equal(task.stationId, STATIONS[idx % STATIONS.length].id, 'station matches the QR sheet mapping');
  }
});

test('a player with a pending tag cannot be tagged again', () => {
  const room = makeRoom(3);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room)[0];
  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  room.tagImpostorAction(impostor.id, crew.id);
  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  assert.throws(() => room.tagImpostorAction(impostor.id, crew.id), /TAG_PENDING/);
});

test('the jester can fix a hack like the crew', () => {
  const room = makeRoom(5, { enabledSpecials: ['jester'] });
  room.start();
  const jester = room.players.find((p) => p.role === 'jester')!;
  (room as unknown as { hackUntil: number }).hackUntil = Date.now() + 30000;
  room.fixHack(jester.id);
  assert.equal((room as unknown as { hackUntil: number | null }).hackUntil, null);
});

test('bodies appear at the victim\'s last station and can only be reported there', () => {
  const room = makeRoom(4);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);
  const task = room.tasks.find((t) => t.assignedTo === crew[0].id && !t.fake && !t.common)!;
  room.completeTask(crew[0].id, task.id, stationCode(task.stationId));
  room.tagImpostorAction(impostor.id, crew[0].id);
  room.confirmTag(crew[0].id);
  assert.ok(crew[0].ghost);
  assert.equal(room.phase, 'meeting');
  room.skipDiscussion(crew[1].id);
  for (const p of room.players) {
    if (!p.ghost) room.castVote(p.id, null);
  }
  assert.equal(room.phase, 'playing');
  room.meetingCooldownUntil = 0;

  const other = STATIONS.find((s) => s.id !== task.stationId)!;
  assert.throws(() => room.reportBody(crew[1].id, stationCode(other.id)), /NO_BODY/, 'no body at the wrong station');
  room.reportBody(crew[1].id, stationCode(task.stationId));
  assert.equal(room.phase, 'meeting', 'scanning the body station reports it');
  assert.equal(room.meetingReason, 'report');
});

test('a victim who never scanned a task is reportable from any station', () => {
  const room = makeRoom(4);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);
  room.tagImpostorAction(impostor.id, crew[0].id);
  room.confirmTag(crew[0].id);
  room.skipDiscussion(crew[1].id);
  for (const p of room.players) {
    if (!p.ghost) room.castVote(p.id, null);
  }
  room.meetingCooldownUntil = 0;
  const anyStation = STATIONS[0];
  room.reportBody(crew[1].id, stationCode(anyStation.id));
  assert.equal(room.phase, 'meeting');
});

test('common tasks are shared by all crew and never appear as impostor fakes', () => {
  const room = makeRoom(4, { commonTasks: 1 });
  room.start();
  const crew = crewOf(room);
  const common = room.tasks.filter((t) => t.common);
  assert.equal(common.length, crew.length, 'one common task copy per crew member');
  const texts = new Set(common.map((t) => t.text.en));
  assert.equal(texts.size, 1, 'all crew share the same common task');
  const fakes = room.tasks.filter((t) => t.fake);
  assert.ok(fakes.every((t) => !texts.has(t.text.en)), 'impostor fakes exclude the common task');
});

test('the scientist can check vitals three times per game', () => {
  const room = makeRoom(4, { enabledSpecials: ['scientist'] });
  room.start();
  const scientist = room.players.find((p) => p.special === 'scientist')!;
  const vitals = room.useVitals(scientist.id);
  assert.ok(vitals.alive.length === 4, 'all players alive at start');
  assert.equal(vitals.dead.length, 0);
  room.useVitals(scientist.id);
  room.useVitals(scientist.id);
  assert.throws(() => room.useVitals(scientist.id), /NO_VITALS_LEFT/, 'three uses per game');
  const crew = crewOf(room).find((p) => p.id !== scientist.id)!;
  assert.throws(() => room.useVitals(crew.id), /NOT_SCIENTIST/);
  assert.equal(room.view(scientist.id).you.vitalsLeft, 0);
});

test('a tagged player can deny the kill; the impostor cooldown stays used', () => {
  const room = makeRoom(3, { killCooldownSeconds: 30 });
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room)[0];
  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  room.tagImpostorAction(impostor.id, crew.id);
  room.denyTag(crew.id);
  assert.ok(!crew.ghost, 'a denied tag does not kill');
  assert.ok(!room.pendingTags.has(crew.id), 'the pending tag is cleared');
  assert.ok(Date.now() < (room.tagReadyAt.get(impostor.id) ?? 0), 'the impostor cooldown stays consumed');
  assert.equal(room.phase, 'playing', 'no meeting starts after a deny');
  assert.throws(() => room.denyTag(crew.id), /NOT_TAGGED/, 'denying twice fails');
  assert.throws(() => room.confirmTag(crew.id), /NOT_TAGGED/, 'confirming after a deny fails');
});

test('a ghost impostor cannot tag anymore', () => {
  const room = makeRoom(4);
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);
  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  room.tagImpostorAction(impostor.id, crew[0].id);
  room.confirmTag(crew[0].id);
  assert.ok(crew[0].ghost);

  impostor.ghost = true;
  assert.throws(() => room.tagImpostorAction(impostor.id, crew[1].id), /GHOST_CANNOT_TAG/);
});

test('the doctor shield is once per game, not per meeting', () => {
  const room = makeRoom(5, { enabledSpecials: ['doctor'] });
  room.start();
  const doctor = room.players.find((p) => p.special === 'doctor')!;
  const victim = room.players.find((p) => p.role === 'crew' && p.special === null)!;

  room.shield(doctor.id, victim.id);
  room.callMeeting(victim.id, 'emergency');
  room.skipDiscussion(victim.id);
  room.castVote(doctor.id, null);
  room.castVote(victim.id, null);
  const others = room.players.filter((p) => !p.ghost && p.id !== doctor.id && p.id !== victim.id);
  for (const o of others) room.castVote(o.id, null);
  assert.equal(room.phase, 'playing');

  assert.throws(() => room.shield(doctor.id, others[0].id), /SHIELD_USED/, 'shield is not recharged by meetings');
});

test('the sheriff cannot shoot the jester', () => {
  const room = makeRoom(5, { enabledSpecials: ['sheriff', 'jester'] });
  room.start();
  const sheriff = room.players.find((p) => p.special === 'sheriff')!;
  const jester = room.players.find((p) => p.role === 'jester')!;
  assert.throws(() => room.sheriffShoot(sheriff.id, jester.id), /INVALID_TARGET/);
  assert.ok(!jester.ghost);
  assert.equal(room.sheriffShotUsed, false, 'the shot is not wasted on the jester');
});

test('emergency meetings are limited and meetings have a cooldown', () => {
  const room = makeRoom(4);
  room.start();
  const crew = crewOf(room);

  room.callMeeting(crew[0].id, 'emergency');
  room.skipDiscussion(crew[0].id);
  for (const p of room.players) {
    if (!p.ghost) room.castVote(p.id, null);
  }
  assert.equal(room.phase, 'playing');

  assert.throws(() => room.callMeeting(crew[1].id, 'emergency'), /MEETING_COOLDOWN/, 'cooldown after each meeting');

  room.meetingCooldownUntil = 0;
  assert.throws(() => room.callMeeting(crew[0].id, 'emergency'), /NO_EMERGENCY_LEFT/, 'one emergency per player');
  room.callMeeting(crew[1].id, 'emergency');
  assert.equal(room.phase, 'meeting', 'each player has their own emergency meeting');
});

test('sabotage has a cooldown', () => {
  const room = makeRoom(3);
  room.start();
  const impostor = impostorOf(room);

  room.sabotage('lock', impostor.id);
  assert.throws(() => room.sabotage('lock', impostor.id), /SABOTAGE_COOLDOWN/);
  assert.throws(() => room.sabotage('alarm', impostor.id), /SABOTAGE_COOLDOWN/);

  room.sabotageReadyAt = Date.now() - 1;
  room.sabotage('alarm', impostor.id);
  assert.ok(room.alarmFixStation, 'sabotage works again after the cooldown');
});

test('offline players cannot be tagged and orphan tasks get reassigned', () => {
  const room = makeRoom(5, { tasksPerCrew: 2 });
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);
  const leaver = crew[0];
  room.tagReadyAt.set(impostor.id, Date.now() - 1);

  room.removePlayer(leaver.id);
  assert.ok(!leaver.connected);
  assert.throws(() => room.tagImpostorAction(impostor.id, leaver.id), /INVALID_TARGET/, 'offline players cannot be tagged');

  const openBefore = room.tasks.filter((t) => t.assignedTo === leaver.id && !t.done).length;
  assert.ok(openBefore > 0);
  room.reassignOrphanTasks();
  assert.equal(room.tasks.filter((t) => t.assignedTo === leaver.id && !t.done).length, openBefore, 'too early: nothing reassigned yet');

  leaver.disconnectedAt = Date.now() - 61000;
  room.reassignOrphanTasks();
  assert.equal(room.tasks.filter((t) => t.assignedTo === leaver.id && !t.done).length, 0, 'open tasks moved to connected crew');
  assert.ok(room.tasks.every((t) => !t.fake || t.done || t.assignedTo !== null));
});

test('disconnect in lobby keeps the player for a grace period, then the sweep removes them', () => {
  const room = makeRoom(4);
  room.markDisconnected('p1');
  assert.ok(room.players.some((p) => p.id === 'p1'), 'player stays seated right after disconnect');
  assert.ok(!room.players.find((p) => p.id === 'p1')!.connected);

  room.players.find((p) => p.id === 'p1')!.disconnectedAt = Date.now() - LOBBY_KICK_MS - 1;
  room.sweep();
  assert.ok(!room.players.some((p) => p.id === 'p1'), 'sweep removes the player after the lobby timeout');
  assert.ok(room.players.some((p) => p.id === 'p0'), 'connected players are untouched');
});

test('heartbeat timeout marks idle players offline and a ping reconnects them', () => {
  const room = makeRoom(4);
  const idle = room.players.find((p) => p.id === 'p2')!;
  idle.lastSeen = Date.now() - HEARTBEAT_TIMEOUT_MS - 1;
  room.sweep();
  assert.ok(!idle.connected, 'stale heartbeat marks the player offline');
  assert.ok(idle.disconnectedAt !== null);

  assert.equal(room.touchPlayer(idle.id), true);
  assert.ok(idle.connected, 'a fresh ping reconnects the player');
  assert.equal(idle.disconnectedAt, null);
});

test('explicit leave in lobby removes the player immediately', () => {
  const room = makeRoom(4);
  room.removePlayer('p3');
  assert.ok(!room.players.some((p) => p.id === 'p3'), 'voluntary leave has no grace period');
});

test('disconnect during the game keeps the player seated for reconnect', () => {
  const room = makeRoom(5);
  room.start();
  const crew = crewOf(room);
  room.markDisconnected(crew[0].id);
  room.sweep();
  assert.ok(room.players.some((p) => p.id === crew[0].id), 'in-game players are never swept, only marked offline');
});

test('scientist can be enabled in settings', () => {
  const room = makeRoom(4);
  room.updateSettings('p0', { enabledSpecials: ['scientist'] });
  assert.deepEqual(room.settings.enabledSpecials, ['scientist'], 'scientist toggle must not be filtered out');
});

test('jester keeps the impostor from winning by crew parity', () => {
  const room = makeRoom(4, { enabledSpecials: ['jester'], tasksPerCrew: 1 });
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room);
  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  room.tagImpostorAction(impostor.id, crew[0].id);
  room.confirmTag(crew[0].id);

  assert.equal(room.phase, 'meeting', 'one crew + one jester alive: no parity win yet');
  assert.equal(room.winner, null);

  room.skipDiscussion(crew[1].id);
  room.castVote(impostor.id, null);
  room.castVote(crew[1].id, null);
  room.castVote(room.players.find((p) => p.role === 'jester')!.id, null);
  assert.equal(room.phase, 'playing', 'skip vote returns to playing');

  const jester = room.players.find((p) => p.role === 'jester')!;
  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  room.tagImpostorAction(impostor.id, jester.id);
  room.confirmTag(jester.id);
  assert.equal(room.phase, 'gameover', 'only the jester left: impostor parity win');
  assert.equal(room.winner, 'impostor');
});

test('special roles of other players are hidden during the game', () => {
  const room = makeRoom(5, { enabledSpecials: ['doctor', 'sheriff', 'scientist'] });
  room.start();
  const crew = crewOf(room);
  const doctor = crew.find((p) => p.special === 'doctor')!;
  const other = crew.find((p) => p.id !== doctor.id)!;

  const ownView = room.view(doctor.id);
  assert.equal(ownView.players.find((p) => p.id === doctor.id)!.special, 'doctor', 'own special stays visible');
  assert.equal(ownView.players.find((p) => p.id === other.id)!.special, null, 'other specials are hidden');
  assert.equal(ownView.players.find((p) => p.id === other.id)!.role, null);

  const lobbyRoom = makeRoom(3);
  lobbyRoom.addPlayer('x', 'X', false);
  assert.equal(lobbyRoom.view('p0').players.find((p) => p.id === 'x')!.special, null, 'unset specials stay null in lobby');
});

test('lock sabotage skips already locked tasks', () => {
  const room = makeRoom(4, { tasksPerCrew: 2 });
  room.start();
  const impostor = impostorOf(room);
  room.sabotageReadyAt = Date.now() - 1;
  room.sabotage('lock', impostor.id);
  const firstLocked = room.tasks.filter((t) => t.lockedUntil && t.lockedUntil > Date.now());
  assert.equal(firstLocked.length, 1);

  room.sabotageReadyAt = Date.now() - 1;
  room.sabotage('lock', impostor.id);
  const locked = room.tasks.filter((t) => t.lockedUntil && t.lockedUntil > Date.now());
  assert.equal(locked.length, 2, 'second lock must hit a different, unlocked task');
});

test('finishing the game clears an active alarm', () => {
  const room = makeRoom(4);
  room.start();
  const impostor = impostorOf(room);
  room.sabotage('alarm', impostor.id);
  assert.ok(room.alarmFixStation);
  const victim = room.players.find((p) => p.role === 'crew')!;
  room.tagImpostorAction(impostor.id, victim.id);
  room.confirmTag(victim.id);
  const voter = room.players.find((p) => !p.ghost && p.id !== impostor.id)!;
  room.skipDiscussion(voter.id);
  for (const p of room.players.filter((x) => !x.ghost)) room.castVote(p.id, impostor.id);
  assert.equal(room.phase, 'gameover');
  assert.equal(room.alarmFixStation, null, 'no alarm state leaks into the gameover screen');
});

test('host view reveals ghosts only after a meeting resolves', () => {
  const room = makeRoom(4);
  room.start();
  const impostor = impostorOf(room);
  const victim = room.players.find((p) => p.role === 'crew')!;
  room.tagImpostorAction(impostor.id, victim.id);
  room.confirmTag(victim.id);
  assert.ok(victim.ghost, 'victim is a ghost after confirming');
  assert.ok(
    !room.hostView().players.find((p) => p.id === victim.id)!.ghost,
    'ghost is hidden on the dashboard before the meeting resolves',
  );
  const voter = room.players.find((p) => !p.ghost && p.id !== impostor.id)!;
  room.skipDiscussion(voter.id);
  for (const p of room.players.filter((x) => !x.ghost)) room.castVote(p.id, null);
  assert.equal(room.phase, 'playing');
  assert.ok(
    room.hostView().players.find((p) => p.id === victim.id)!.ghost,
    'ghost is revealed on the dashboard after the meeting',
  );
});

test('orphaned common task copies are dropped instead of duplicated onto other crew', () => {
  const room = makeRoom(4, { commonTasks: 1, tasksPerCrew: 1 });
  room.start();
  const victim = crewOf(room)[0];
  victim.connected = false;
  victim.disconnectedAt = Date.now() - 61000;
  room.reassignOrphanTasks();
  assert.equal(room.tasks.filter((t) => t.assignedTo === victim.id).length, 0, 'gone player keeps no tasks');
  for (const other of crewOf(room).filter((p) => p.id !== victim.id)) {
    const commons = room.tasks.filter((t) => t.common && t.assignedTo === other.id);
    assert.equal(commons.length, 1, 'no duplicate common task copies');
  }
});

test('guard records station visits and can view the log once per game', () => {
  const room = makeRoom(4, { enabledSpecials: ['guard'] });
  room.start();
  const guard = room.players.find((p) => p.special === 'guard');
  assert.ok(guard, 'guard role assigned');
  const crew = crewOf(room).find((p) => p.id !== guard!.id)!;
  const task = room.tasks.find((t) => t.assignedTo === crew.id && !t.fake)!;
  room.completeTask(crew.id, task.id, stationCode(task.stationId));
  const log = room.useGuardLog(guard.id);
  assert.equal(log.length, 1);
  assert.equal(log[0].name, crew.name);
  assert.equal(log[0].stationId, task.stationId);
  assert.throws(() => room.useGuardLog(guard.id), /NO_GUARD_LEFT/);
  const other = room.players.find((p) => p.id !== guard.id)!;
  assert.throws(() => room.useGuardLog(other.id), /NOT_GUARD/);
});

test('a freshly created empty room survives sweeps until the close grace period', () => {
  const room = track(new Room(io, 'GRACE'));
  let empties = 0;
  room.onEmpty = () => empties++;
  room.sweep();
  assert.equal(empties, 0, 'an empty room is not closed immediately');
  room.emptySince = Date.now() - GAME_CLOSE_MS - 1;
  room.sweep();
  assert.equal(empties, 1, 'an empty room closes after the grace period');
  room.close();
});

test('a joined player resets the empty-room grace timer', () => {
  const room = track(new Room(io, 'GRACE2'));
  let empties = 0;
  room.onEmpty = () => empties++;
  room.sweep();
  room.emptySince = Date.now() - GAME_CLOSE_MS - 1;
  room.addPlayer('p0', 'P0', false);
  room.sweep();
  assert.equal(empties, 0, 'a player joining keeps the room alive');
  room.close();
});

test('room signals empty once every player has been gone too long', () => {
  const room = makeRoom(3);
  let empties = 0;
  room.onEmpty = () => empties++;
  room.start();
  const now = Date.now();
  for (const p of room.players) {
    p.connected = false;
    p.disconnectedAt = now - GAME_CLOSE_MS - 1;
  }
  room.sweep();
  assert.equal(empties, 1, 'onEmpty fires after the game grace period');

  room.sweep();
  assert.equal(empties, 1, 'onEmpty does not fire twice for the same state');
});

test('disconnected players keep the room alive; only truly empty rooms are destroyed', () => {
  const manager = new GameManager(io as unknown as Server);
  const room = track(manager.create());
  room.addPlayer('p0', 'P0', false);
  room.markDisconnected('p0');
  manager.closeIfEmpty(room.code);
  assert.ok(manager.get(room.code), 'a seated but disconnected player keeps the room alive');

  const room2 = track(manager.create());
  const token2 = room2.addPlayer('p0', 'P0', false);
  room2.players = [];
  manager.closeIfEmpty(room2.code);
  assert.ok(!manager.get(room2.code), 'a room without players is destroyed');
  assert.equal(manager.resume(token2), undefined, 'tokens die with the room');
});

test('lobby sweep removes kicked players and invalidates their session tokens', () => {
  const room = makeRoom(3);
  const token = room.addPlayer('late', 'Ghosty', false);
  const ghost = room.players.find((p) => p.name === 'Ghosty')!;
  room.markDisconnected(ghost.id);
  ghost.disconnectedAt = Date.now() - LOBBY_KICK_MS - 1;
  room.sweep();
  assert.ok(!room.players.some((p) => p.id === ghost.id), 'kicked after the lobby timeout');
  assert.equal(room.resumeByToken(token, 'new'), null, 'kicked player token is invalidated');
});

test('a failed sabotage does not consume the sabotage cooldown', () => {
  const room = makeRoom(3);
  room.start();
  const impostor = impostorOf(room);

  room.sabotage('alarm', impostor.id);
  room.sabotageReadyAt = 0;
  assert.throws(() => room.sabotage('alarm', impostor.id), /ALARM_ACTIVE/);
  assert.equal(room.sabotageReadyAt, 0, 'a blocked alarm sabotage burns no cooldown');
  room.fixAlarm(impostor.id, stationCode(room.alarmFixStation!));

  room.sabotage('lock', impostor.id);
  assert.ok(room.sabotageReadyAt > Date.now(), 'a successful lock sets the cooldown');
  room.tasks.forEach((t) => { t.lockedUntil = null; });
  room.tasks.forEach((t) => { if (!t.fake) t.done = true; });
  room.sabotageReadyAt = 0;
  assert.throws(() => room.sabotage('lock', impostor.id), /NO_OPEN_TASK/);
  assert.equal(room.sabotageReadyAt, 0, 'a failed lock sabotage burns no cooldown');
});

test('resuming with a token remaps votes, pending tags and one-shot counters to the new socket id', () => {
  const room = makeRoom(5, { enabledSpecials: ['sheriff'] });
  room.start();
  const impostor = impostorOf(room);
  const crew = crewOf(room)[0];
  const crewToken = room.tokenFor(crew.id)!;

  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  room.tagImpostorAction(impostor.id, crew.id);
  const oldCrewId = crew.id;
  assert.ok(room.pendingTags.has(oldCrewId));

  const newId = 'crew-new-socket';
  room.resumeByToken(crewToken, newId);
  assert.ok(room.pendingTags.has(newId), 'pending tag follows the new socket id');
  assert.ok(!room.pendingTags.has(oldCrewId));
  room.confirmTag(newId);
  assert.ok(room.players.find((p) => p.id === newId)!.ghost, 'tagged player can confirm after resume');

  const room2 = makeRoom(5);
  room2.start();
  const imp2 = impostorOf(room2);
  const crew2 = crewOf(room2)[0];
  const crew2Token = room2.tokenFor(crew2.id)!;
  room2.phase = 'voting';
  room2.castVote(crew2.id, imp2.id);
  const oldCrew2Id = crew2.id;
  room2.resumeByToken(crew2Token, 'crew2-new');
  assert.ok(room2.votes.has('crew2-new'), 'vote follows the new socket id');
  assert.ok(!room2.votes.has(oldCrew2Id), 'old vote entry is removed');
  assert.equal(room2.votes.get('crew2-new'), imp2.id);
  assert.throws(() => room2.castVote('crew2-new', null), /ALREADY_VOTED/, 'no double vote after resume');
});

test('a lobby-kicked player is told the room is gone instead of a frozen screen', () => {
  const events: Array<{ to: string; event: string }> = [];
  const recordingIo = {
    to: (target: string) => ({
      emit: (event: string) => {
        events.push({ to: target, event });
      },
    }),
  } as unknown as Server;
  const room = track(new Room(recordingIo, 'TEST'));
  room.addPlayer('p0', 'P0', false);
  const token = room.addPlayer('p1', 'Late', false);
  room.markDisconnected('p1');
  room.players.find((p) => p.id === 'p1')!.disconnectedAt = Date.now() - LOBBY_KICK_MS - 1;
  room.sweep();
  assert.ok(!room.players.some((p) => p.id === 'p1'));
  assert.ok(events.some((e) => e.to === 'p1' && e.event === 'room:close'), 'kicked socket receives room:close');
  assert.equal(room.resumeByToken(token, 'new'), null);
});

test('the executioner wins when their target is voted out', () => {
  const room = makeRoom(5, { enabledSpecials: ['executioner'] });
  room.start();
  const exec = room.players.find((p) => p.role === 'executioner')!;
  const target = room.players.find((p) => p.id === room.executionerTargetId)!;
  assert.ok(exec && target && exec.id !== target.id);
  assert.ok(room.tasks.filter((t) => t.assignedTo === exec.id).every((t) => t.fake), 'executioner only gets fake tasks');
  assert.equal(room.view(exec.id).you.executionerTarget, target.id);
  assert.equal(room.view(target.id).you.executionerTarget, null, 'target identity stays hidden from others');

  room.phase = 'voting';
  for (const p of room.alivePlayers()) room.castVote(p.id, target.id);
  assert.equal(room.phase, 'gameover');
  assert.equal(room.winner, 'executioner');
  assert.equal(room.winReason, 'executioner_target');
});

test('tagging the noisemaker alerts everyone with the station', () => {
  const events: Array<{ to: string; event: string; data: unknown }> = [];
  const recordingIo = {
    to: (target: string) => ({
      emit: (event: string, data?: unknown) => {
        events.push({ to: target, event, data });
      },
    }),
  } as unknown as Server;
  const room = track(new Room(recordingIo, 'TEST'));
  for (let i = 0; i < 5; i++) room.addPlayer(`p${i}`, `P${i}`, false);
  room.settings = { ...DEFAULT_SETTINGS, killCooldownSeconds: 0, enabledSpecials: ['noisemaker'] };
  room.start();
  const noise = room.players.find((p) => p.special === 'noisemaker')!;
  const impostor = impostorOf(room);
  noise.lastStationId = 'C';

  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  room.tagImpostorAction(impostor.id, noise.id);
  room.confirmTag(noise.id);

  const alert = events.find((e) => e.event === 'noisemaker:alert');
  assert.ok(alert, 'room-wide alert emitted');
  assert.deepEqual((alert as { data: { playerId: string; stationId: string } }).data, { playerId: noise.id, name: noise.name, stationId: 'C' });
  assert.ok(room.stats.some((s) => s.type === 'noisemaker' && s.target === noise.name), 'alert shows up in the stats');
});

test('a denied tag does not trigger the noisemaker alert', () => {
  const events: Array<{ event: string }> = [];
  const recordingIo = {
    to: (target: string) => ({
      emit: (event: string) => {
        events.push({ event });
      },
    }),
  } as unknown as Server;
  const room = track(new Room(recordingIo, 'TEST'));
  for (let i = 0; i < 5; i++) room.addPlayer(`p${i}`, `P${i}`, false);
  room.settings = { ...DEFAULT_SETTINGS, killCooldownSeconds: 0, enabledSpecials: ['noisemaker'] };
  room.start();
  const noise = room.players.find((p) => p.special === 'noisemaker')!;
  const impostor = impostorOf(room);
  room.tagReadyAt.set(impostor.id, Date.now() - 1);
  room.tagImpostorAction(impostor.id, noise.id);
  room.denyTag(noise.id);
  assert.ok(!events.some((e) => e.event === 'noisemaker:alert'));
  assert.equal(noise.ghost, false);
});

test('the engineer can fix an active sabotage once from anywhere', () => {
  const room = makeRoom(5, { enabledSpecials: ['engineer'] });
  room.start();
  const engineer = room.players.find((p) => p.special === 'engineer')!;
  const impostor = impostorOf(room);
  assert.equal(room.view(engineer.id).you.canEngineer, true);
  assert.throws(() => room.useEngineerFix(engineer.id), /NOTHING_TO_FIX/);

  room.sabotage('alarm', impostor.id);
  room.useEngineerFix(engineer.id);
  assert.equal(room.alarmFixStation, null, 'alarm fixed remotely');
  assert.equal(room.view(engineer.id).you.engineerLeft, 0);
  assert.throws(() => room.useEngineerFix(engineer.id), /NO_ENGINEER_LEFT/);

  const room2 = makeRoom(5, { enabledSpecials: ['engineer'] });
  room2.start();
  const engineer2 = room2.players.find((p) => p.special === 'engineer')!;
  const impostor2 = impostorOf(room2);
  room2.sabotageReadyAt = 0;
  room2.sabotage('lock', impostor2.id);
  room2.useEngineerFix(engineer2.id);
  assert.ok(room2.tasks.every((t) => !t.lockedUntil || t.lockedUntil <= Date.now()), 'locks cleared remotely');
});

test('station names are sanitized and used for labels', () => {
  const room = makeRoom(3);
  room.updateSettings('p0', { stationNames: ['  Kitchen  ', '', 'Flur', 'x'.repeat(50)] });
  assert.equal(room.settings.stationNames[0], 'Kitchen');
  assert.equal(room.settings.stationNames[1], '');
  assert.equal(room.settings.stationNames[2], 'Flur');
  assert.equal(room.settings.stationNames[3].length, 30);
  assert.equal(room.settings.stationNames.length, 8);
  assert.equal(stationLabel(room.settings, 'A'), 'Kitchen');
  assert.equal(stationLabel(room.settings, 'B'), 'B');
  room.updateSettings('p0', { confirmEjects: false });
  assert.equal(room.settings.confirmEjects, false);
});
