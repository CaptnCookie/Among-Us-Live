import {
  DEFAULT_SETTINGS,
  HEARTBEAT_TIMEOUT_MS,
  LOBBY_KICK_MS,
  OPTIONAL_ROLES,
  QR_PREFIX,
  type HostView,
  STATIONS,
  stationCode,
  type GamePhase,
  type GameSettings,
  type MeetingReason,
  type PlayerState,
  type RoomView,
  type Role,
  type SabotageType,
  type GameStat,
  type Task,
  type VoteTally,
  type WinReason,
} from '@aul/shared';
import { TASK_PACK, COOP_TASK_PACK } from '@aul/shared/tasks';
import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';

const LOCK_SECONDS = 60;
export const GAME_CLOSE_MS = 300_000;
const HACK_SECONDS = 30;
const HACK_WINDOW_SECONDS = 12;
const SABOTAGE_COOLDOWN_SECONDS = 20;
const MEETING_COOLDOWN_MS = 10000;
const TASK_REASSIGN_AFTER_MS = 60000;

function makeCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Room {
  code: string;
  hostId = '';
  hostToken = '';
  phase: GamePhase = 'lobby';
  settings: GameSettings = { ...DEFAULT_SETTINGS };
  players: PlayerState[] = [];
  tasks: Task[] = [];
  votes = new Map<string, string | null>();
  meetingReason: MeetingReason | null = null;
  discussionEndsAt: number | null = null;
  votingEndsAt: number | null = null;
  voteResult: RoomView['voteResult'] = null;
  alarmFixStation: string | null = null;
  winner: Role | null = null;
  winReason: WinReason | null = null;
  sessionEndsAt: number | null = null;
  tokens = new Map<string, PlayerState>();
  shieldTargetId: string | null = null;
  shieldUsed = false;
  sheriffShotUsed = false;
  hackWindowUntil: number | null = null;
  hackUntil: number | null = null;
  hackCode = '';
  nextHackWindowAt: number | null = null;
  tagReadyAt = new Map<string, number>();
  pendingTags = new Map<string, string>();
  emergencyUsed = new Set<string>();
  meetingCooldownUntil = 0;
  sabotageReadyAt = 0;
  corpses: { playerId: string; stationId: string | null }[] = [];
  revealedGhosts = new Set<string>();
  visits: { playerId: string; stationId: string; at: number }[] = [];
  vitalsUsed = 0;
  guardUsed = 0;
  engineerUsed = 0;
  executionerTargetId: string | null = null;
  stats: GameStat[] = [];
  onEmpty: (() => void) | null = null;
  emptySince: number | null = null;
  private timers: NodeJS.Timeout[] = [];
  private sweeper: NodeJS.Timeout;
  private closeSignaled = false;

  constructor(public io: Server, code: string) {
    this.code = code;
    this.sweeper = setInterval(() => this.sweep(), 5000);
  }

  addPlayer(id: string, name: string, isHost: boolean): string {
    const used = new Set(this.players.map((p) => p.color));
    let color = 0;
    while (used.has(color)) color++;
    const player: PlayerState = { id, name, isHost, role: null, special: null, ghost: false, connected: true, color, disconnectedAt: null, lastSeen: Date.now(), lastStationId: null };
    this.players.push(player);
    const token = randomUUID();
    this.tokens.set(token, player);
    return token;
  }

  tokenFor(playerId: string): string | null {
    for (const [token, p] of this.tokens) {
      if (p.id === playerId) return token;
    }
    return null;
  }

  private rekeyPlayer(oldId: string, newId: string): void {
    if (this.votes.has(oldId)) {
      this.votes.set(newId, this.votes.get(oldId)!);
      this.votes.delete(oldId);
    }
    if (this.pendingTags.has(oldId)) {
      this.pendingTags.set(newId, this.pendingTags.get(oldId)!);
      this.pendingTags.delete(oldId);
    }
    for (const [target, by] of [...this.pendingTags]) {
      if (by === oldId) this.pendingTags.set(target, newId);
    }
    if (this.tagReadyAt.has(oldId)) {
      this.tagReadyAt.set(newId, this.tagReadyAt.get(oldId)!);
      this.tagReadyAt.delete(oldId);
    }
    if (this.emergencyUsed.has(oldId)) {
      this.emergencyUsed.add(newId);
      this.emergencyUsed.delete(oldId);
    }
    if (this.revealedGhosts.has(oldId)) {
      this.revealedGhosts.add(newId);
      this.revealedGhosts.delete(oldId);
    }
    if (this.shieldTargetId === oldId) this.shieldTargetId = newId;
    for (const v of this.visits) if (v.playerId === oldId) v.playerId = newId;
    for (const c of this.corpses) if (c.playerId === oldId) c.playerId = newId;
  }

  resumeByToken(token: string, newId: string): PlayerState | null {
    const p = this.tokens.get(token);
    if (!p) return null;
    const oldId = p.id;
    p.id = newId;
    p.connected = true;
    p.disconnectedAt = null;
    p.lastSeen = Date.now();
    if (oldId !== newId) this.rekeyPlayer(oldId, newId);
    return p;
  }

  reattach(name: string, newId: string): void {
    const p = this.players.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!p) throw new Error('PLAYER_NOT_FOUND');
    if (p.connected && p.id !== newId) throw new Error('NAME_TAKEN');
    const oldId = p.id;
    p.id = newId;
    p.connected = true;
    p.disconnectedAt = null;
    p.lastSeen = Date.now();
    if (oldId !== newId) this.rekeyPlayer(oldId, newId);
  }

  removePlayer(id: string): void {
    const p = this.players.find((x) => x.id === id);
    if (!p) return;
    if (this.phase === 'lobby') {
      this.players = this.players.filter((x) => x.id !== id);
      for (const [token, t] of this.tokens) {
        if (t.id === id) this.tokens.delete(token);
      }
    } else {
      this.markDisconnected(id);
    }
  }

  markDisconnected(id: string): void {
    const p = this.players.find((x) => x.id === id);
    if (!p || !p.connected) return;
    p.connected = false;
    p.disconnectedAt = Date.now();
  }

  touchPlayer(id: string): boolean {
    const p = this.players.find((x) => x.id === id);
    if (!p) return false;
    p.lastSeen = Date.now();
    if (!p.connected) {
      p.connected = true;
      p.disconnectedAt = null;
      this.closeSignaled = false;
      return true;
    }
    return false;
  }

  sweep(): void {
    const now = Date.now();
    let changed = false;
    for (const p of this.players) {
      if (p.connected && now - p.lastSeen > HEARTBEAT_TIMEOUT_MS) {
        p.connected = false;
        p.disconnectedAt = now;
        changed = true;
      }
    }
    if (this.phase === 'lobby') {
      const kept = this.players.filter(
        (p) => p.connected || !p.disconnectedAt || now - p.disconnectedAt < LOBBY_KICK_MS,
      );
      if (kept.length !== this.players.length) {
        const removedIds = new Set(this.players.filter((p) => !kept.includes(p)).map((p) => p.id));
        for (const [token, t] of this.tokens) {
          if (removedIds.has(t.id)) this.tokens.delete(token);
        }
        this.players = kept;
        changed = true;
        for (const id of removedIds) this.io.to(id).emit('room:close');
      }
    }
    if (changed) broadcast(this.io, this);
    let allGone = false;
    if (this.players.length === 0) {
      if (this.emptySince === null) this.emptySince = now;
      allGone = now - this.emptySince >= GAME_CLOSE_MS;
    } else {
      this.emptySince = null;
      allGone =
        this.phase !== 'lobby' &&
        this.players.every((p) => !p.connected) &&
        now - Math.max(...this.players.map((p) => p.disconnectedAt ?? now)) >= GAME_CLOSE_MS;
    }
    if (allGone && !this.closeSignaled) {
      this.closeSignaled = true;
      this.onEmpty?.();
    }
  }

  alivePlayers(): PlayerState[] {
    return this.players.filter((p) => !p.ghost);
  }

  aliveImpostors(): PlayerState[] {
    return this.alivePlayers().filter((p) => p.role === 'impostor');
  }

  aliveCrew(): PlayerState[] {
    return this.alivePlayers().filter((p) => p.role === 'crew');
  }

  start(): void {
    const count = this.players.length;
    const impostorCount = Math.max(1, Math.min(this.settings.impostorCount, Math.floor((count - 1) / 2) || 1));
    const order = shuffle(this.players.map((p) => p.id));
    const impostors = new Set(order.slice(0, impostorCount));
    for (const p of this.players) {
      p.role = impostors.has(p.id) ? 'impostor' : 'crew';
      p.special = null;
    }
    for (const p of this.players) p.ghost = false;

    const wantsJester = this.settings.enabledSpecials.includes('jester');
    const wantsExecutioner = this.settings.enabledSpecials.includes('executioner');
    const others = shuffle(this.players.filter((p) => p.role === 'crew'));
    let idx = 0;
    if (wantsJester && idx < others.length) others[idx++].role = 'jester';
    if (wantsExecutioner && idx < others.length) others[idx++].role = 'executioner';
    for (const special of shuffle(this.settings.enabledSpecials.filter((x) => x !== 'jester' && x !== 'executioner'))) {
      if (idx >= others.length) break;
      others[idx++].special = special;
    }
    const executioner = this.players.find((p) => p.role === 'executioner');
    this.executionerTargetId = executioner
      ? shuffle(this.players.filter((p) => p.id !== executioner.id && p.role === 'crew'))[0]?.id ??
        shuffle(this.players.filter((p) => p.id !== executioner.id))[0]?.id ??
        null
      : null;

    const crew = this.players.filter((p) => p.role === 'crew');
    const custom = this.settings.customTasks.map((text) => ({ text: { en: text, de: text } }));
    const commonCount = Math.min(this.settings.commonTasks, TASK_PACK.length);
    const commonIndices = new Set(shuffle([...TASK_PACK.keys()]).slice(0, commonCount));
    const commonTemplates = [...commonIndices].map((i) => ({ text: TASK_PACK[i].text, stationId: STATIONS[i % STATIONS.length].id }));
    const pool = shuffle([
      ...TASK_PACK.map((tpl, i) => ({ tpl, i }))
        .filter(({ i }) => !commonIndices.has(i))
        .map(({ tpl, i }) => ({ text: tpl.text, stationId: STATIONS[i % STATIONS.length].id })),
      ...custom.map((c) => ({ text: c.text, stationId: STATIONS[Math.floor(Math.random() * STATIONS.length)].id })),
    ]);
    this.tasks = [];
    let m = 0;
    for (const player of crew) {
      for (const ct of commonTemplates) {
        this.tasks.push({
          id: `m${m}`,
          stationId: ct.stationId,
          text: ct.text,
          assignedTo: player.id,
          done: false,
          lockedUntil: null,
          common: true,
        });
        m++;
      }
    }
    let t = 0;
    for (const player of crew) {
      for (let i = 0; i < this.settings.tasksPerCrew; i++) {
        const template = pool[t % pool.length];
        this.tasks.push({
          id: `t${t}`,
          stationId: template.stationId,
          text: template.text,
          assignedTo: player.id,
          done: false,
          lockedUntil: null,
        });
        t++;
      }
    }

    const coopCrew = shuffle([...crew]);
    const coopPool = shuffle(COOP_TASK_PACK.map((tpl, i) => ({ text: tpl.text, stationId: STATIONS[i % STATIONS.length].id })));
    const pairs = Math.min(this.settings.coopTasks, Math.floor(coopCrew.length / 2));
    for (let i = 0; i < pairs; i++) {
      this.tasks.push({
        id: `c${i}`,
        stationId: coopPool[i % coopPool.length].stationId,
        text: coopPool[i % coopPool.length].text,
        assignedTo: coopCrew[2 * i].id,
        done: false,
        lockedUntil: null,
        coop: true,
        partnerId: coopCrew[2 * i + 1].id,
        scannedBy: [],
      });
    }

    const fakers = this.players.filter((p) => p.role === 'impostor' || p.role === 'jester' || p.role === 'executioner');
    let f = 0;
    for (const player of fakers) {
      for (let i = 0; i < this.settings.tasksPerCrew; i++) {
        const template = pool[(t + f) % pool.length];
        this.tasks.push({
          id: `f${f}`,
          stationId: template.stationId,
          text: template.text,
          assignedTo: player.id,
          done: false,
          lockedUntil: null,
          fake: true,
        });
        f++;
      }
    }

    this.phase = 'playing';
    this.votes.clear();
    this.voteResult = null;
    this.winner = null;
    this.winReason = null;
    this.alarmFixStation = null;
    this.shieldTargetId = null;
    this.shieldUsed = false;
    this.sheriffShotUsed = false;
    this.hackWindowUntil = null;
    this.hackUntil = null;
    this.hackCode = String(Math.floor(1000 + Math.random() * 9000));
    this.nextHackWindowAt = null;
    this.tagReadyAt.clear();
    this.pendingTags.clear();
    this.emergencyUsed.clear();
    this.meetingCooldownUntil = 0;
    this.sabotageReadyAt = 0;
    for (const p of this.players) {
      p.lastStationId = null;
      if (p.role === 'impostor') this.tagReadyAt.set(p.id, Date.now() + this.settings.killCooldownSeconds * 1000);
    }
    this.corpses = [];
    this.revealedGhosts = new Set();
    this.visits = [];
    this.vitalsUsed = 0;
    this.guardUsed = 0;
    this.engineerUsed = 0;
    this.stats = [];
    this.sessionEndsAt = Date.now() + this.settings.sessionSeconds * 1000;
    this.scheduleSessionEnd();
  }

  private scheduleSessionEnd(): void {
    this.clearTimers();
    if (!this.sessionEndsAt) return;
    const ms = Math.max(0, this.sessionEndsAt - Date.now());
    this.timers.push(setTimeout(() => {
      if (this.phase === 'playing') this.finish('impostor', 'timer');
    }, ms + 100));
    this.scheduleHackWindow();
  }

  private scheduleHackWindow(): void {
    const delay = 40000 + Math.floor(Math.random() * 30000);
    this.nextHackWindowAt = Date.now() + delay;
    this.timers.push(
      setTimeout(() => {
        if (this.phase === 'playing') {
          this.hackWindowUntil = Date.now() + HACK_WINDOW_SECONDS * 1000;
          this.nextHackWindowAt = null;
          this.io.to(this.code).emit('hack:window', this.hackWindowUntil);
          broadcast(this.io, this);
        }
        this.timers.push(
          setTimeout(() => {
            if (this.hackWindowUntil && Date.now() >= this.hackWindowUntil) {
              this.hackWindowUntil = null;
              broadcast(this.io, this);
            }
            this.scheduleHackWindow();
          }, HACK_WINDOW_SECONDS * 1000 + 100),
        );
      }, delay),
    );
  }

  reassignOrphanTasks(): void {
    if (this.phase !== 'playing') return;
    const now = Date.now();
    const gone = this.players.filter((p) => !p.connected && p.disconnectedAt && now - p.disconnectedAt >= TASK_REASSIGN_AFTER_MS);
    if (gone.length === 0) return;
    const receivers = this.players.filter((p) => p.connected && p.role === 'crew');
    if (receivers.length === 0) return;
    let r = 0;
    const drop = new Set<Task>();
    for (const g of gone) {
      for (const task of this.tasks) {
        if (task.done || task.fake) continue;
        if (task.common) {
          if (task.assignedTo === g.id) drop.add(task);
          continue;
        }
        if (task.assignedTo === g.id) {
          if (task.coop && task.partnerId) {
            const pool = receivers.filter((x) => x.id !== task.partnerId);
            if (pool.length > 0) {
              task.assignedTo = pool[r % pool.length].id;
              task.scannedBy = (task.scannedBy ?? []).filter((id) => id === task.assignedTo || id === task.partnerId);
              r++;
            } else {
              task.assignedTo = task.partnerId;
              task.partnerId = undefined;
              task.coop = false;
              task.scannedBy = [];
            }
          } else {
            task.assignedTo = receivers[r % receivers.length].id;
            r++;
          }
        } else if (task.partnerId === g.id) {
          const pool = receivers.filter((x) => x.id !== task.assignedTo);
          if (pool.length > 0) {
            task.partnerId = pool[r % pool.length].id;
            task.scannedBy = (task.scannedBy ?? []).filter((id) => id === task.assignedTo || id === task.partnerId);
            r++;
          } else {
            task.partnerId = undefined;
            task.coop = false;
            task.scannedBy = [];
          }
        }
      }
    }
    if (drop.size > 0) this.tasks = this.tasks.filter((t) => !drop.has(t));
  }

  clearTimers(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  close(): void {
    this.clearTimers();
    clearInterval(this.sweeper);
  }

  private remainingTasks(): Task[] {
    return this.tasks.filter((t) => !t.done && !t.fake);
  }

  private checkSessionExpiry(): boolean {
    if (this.phase === 'playing' && this.sessionEndsAt && this.sessionEndsAt <= Date.now()) {
      this.finish('impostor', 'timer');
      return true;
    }
    return false;
  }

  private checkWin(): boolean {
    if (this.phase === 'gameover') return true;
    if (this.remainingTasks().length === 0) {
      this.finish('crew', 'tasks');
      return true;
    }
    const impostors = this.aliveImpostors().length;
    const others = this.alivePlayers().length - impostors;
    if (impostors > 0 && impostors >= others) {
      this.finish('impostor', 'impostors_equal');
      return true;
    }
    return false;
  }

  private finish(winner: Role, reason: WinReason): void {
    this.phase = 'gameover';
    this.winner = winner;
    this.winReason = reason;
    this.clearTimers();
    this.meetingReason = null;
    this.discussionEndsAt = null;
    this.votingEndsAt = null;
    this.alarmFixStation = null;
    this.hackWindowUntil = null;
    this.hackUntil = null;
  }

  private parseStation(value: string): string {
    const parts = value.split(':');
    if (parts.length === 2 && parts[0] === QR_PREFIX) return parts[1];
    if (parts.length === 3 && parts[0] === QR_PREFIX) {
      if (parts[1] !== this.code) throw new Error('WRONG_ROOM_CODE');
      return parts[2];
    }
    throw new Error('WRONG_ROOM_CODE');
  }

  completeTask(playerId: string, taskId: string, stationCodeStr: string): void {
    if (this.alarmFixStation) throw new Error('ALARM_ACTIVE');
    if (this.hackUntil && this.hackUntil > Date.now()) throw new Error('HACK_ACTIVE');
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task || (task.assignedTo !== playerId && task.partnerId !== playerId)) throw new Error('NOT_YOUR_TASK');
    if (task.done) throw new Error('ALREADY_DONE');
    if (task.lockedUntil && task.lockedUntil > Date.now()) throw new Error('TASK_LOCKED');
    const stationId = this.parseStation(stationCodeStr);
    if (stationId !== task.stationId) throw new Error('WRONG_STATION');
    const player = this.players.find((x) => x.id === playerId);
    if (player) player.lastStationId = task.stationId;
    this.recordVisit(playerId, task.stationId);
    if (task.coop) {
      task.scannedBy = task.scannedBy ?? [];
      if (!task.scannedBy.includes(playerId)) task.scannedBy.push(playerId);
      if (task.scannedBy.length < 2) {
        const partnerId = task.assignedTo === playerId ? task.partnerId : task.assignedTo;
        if (partnerId) this.io.to(partnerId).emit('coop:scanned');
        return;
      }
    }
    task.done = true;
    this.checkWin();
  }

  recordVisit(playerId: string, stationId: string): void {
    this.visits.push({ playerId, stationId, at: Date.now() });
    if (this.visits.length > 100) this.visits.splice(0, this.visits.length - 100);
  }

  private recordStat(type: string, by: string, target: string, stationId: string | null): void {
    this.stats.push({ type, by, target, stationId, at: Date.now() });
    if (this.stats.length > 60) this.stats.splice(0, this.stats.length - 60);
  }

  private noisemakerAlert(victim: PlayerState): void {
    if (victim.special !== 'noisemaker') return;
    this.io.to(this.code).emit('noisemaker:alert', { playerId: victim.id, name: victim.name, stationId: victim.lastStationId ?? null });
    this.recordStat('noisemaker', '', victim.name, victim.lastStationId ?? null);
  }

  useGuardLog(playerId: string): { name: string; stationId: string; at: number }[] {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || p.special !== 'guard' || p.ghost) throw new Error('NOT_GUARD');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (this.guardUsed >= 1) throw new Error('NO_GUARD_LEFT');
    this.guardUsed++;
    return this.visits.slice(-12).reverse().map((v) => ({
      name: this.players.find((x) => x.id === v.playerId)?.name ?? '?',
      stationId: v.stationId,
      at: v.at,
    }));
  }

  assertImpostor(playerId: string): void {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || p.role !== 'impostor') throw new Error('ONLY_IMPOSTOR');
  }

  sabotage(type: SabotageType, byId: string): void {
    this.assertImpostor(byId);
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (Date.now() < this.sabotageReadyAt) throw new Error('SABOTAGE_COOLDOWN');
    if (type === 'alarm') {
      if (this.alarmFixStation) throw new Error('ALARM_ACTIVE');
      this.sabotageReadyAt = Date.now() + SABOTAGE_COOLDOWN_SECONDS * 1000;
      this.alarmFixStation = STATIONS[Math.floor(Math.random() * STATIONS.length)].id;
      this.io.to(this.code).emit('alarm', this.alarmFixStation);
    } else if (type === 'lock') {
      const now = Date.now();
      const open = shuffle(this.remainingTasks().filter((t) => !t.lockedUntil || t.lockedUntil <= now));
      const task = open[0];
      if (!task) throw new Error('NO_OPEN_TASK');
      this.sabotageReadyAt = Date.now() + SABOTAGE_COOLDOWN_SECONDS * 1000;
      task.lockedUntil = Date.now() + LOCK_SECONDS * 1000;
    }
  }

  tagImpostorAction(byId: string, targetId: string): void {
    const impostor = this.players.find((x) => x.id === byId);
    if (!impostor || impostor.role !== 'impostor') throw new Error('ONLY_IMPOSTOR');
    if (impostor.ghost) throw new Error('GHOST_CANNOT_TAG');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    const readyAt = this.tagReadyAt.get(byId) ?? 0;
    if (Date.now() < readyAt) throw new Error('TAG_COOLDOWN');
    const target = this.players.find((p) => p.id === targetId);
    if (!target || target.ghost || target.role === 'impostor' || !target.connected) throw new Error('INVALID_TARGET');
    if (this.pendingTags.has(targetId)) throw new Error('TAG_PENDING');
    this.tagReadyAt.set(byId, Date.now() + this.settings.killCooldownSeconds * 1000);
    if (this.shieldTargetId === targetId) {
      this.shieldTargetId = null;
      this.io.to(byId).emit('tag:blocked');
      return;
    }
    this.pendingTags.set(targetId, byId);
    this.io.to(targetId).emit('tagged:you');
  }

  fixAlarm(playerId: string, stationCodeStr: string): void {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || p.ghost) throw new Error('INVALID_TARGET');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (!this.alarmFixStation) throw new Error('NO_ALARM');
    const stationId = this.parseStation(stationCodeStr);
    if (stationId !== this.alarmFixStation) throw new Error('WRONG_STATION');
    this.recordVisit(playerId, stationId);
    this.alarmFixStation = null;
  }

  pressHack(code: string): void {
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (!this.hackWindowUntil || this.hackWindowUntil <= Date.now()) throw new Error('NO_HACK_WINDOW');
    if (this.hackUntil && this.hackUntil > Date.now()) throw new Error('HACK_ACTIVE');
    if (code !== this.hackCode) throw new Error('WRONG_HACK_CODE');
    this.hackWindowUntil = null;
    this.hackUntil = Date.now() + HACK_SECONDS * 1000;
  }

  fixHack(playerId: string): void {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || (p.role !== 'crew' && p.role !== 'jester') || p.ghost) throw new Error('NOT_CREW');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (!this.hackUntil || this.hackUntil <= Date.now()) throw new Error('NO_HACK');
    this.hackUntil = null;
  }

  fixHackByHost(): void {
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (!this.hackUntil || this.hackUntil <= Date.now()) throw new Error('NO_HACK');
    this.hackUntil = null;
  }

  hostView(): HostView {
    const now = Date.now();
    return {
      code: this.code,
      phase: this.phase,
      players: this.players.map((x) => ({
        id: x.id,
        name: x.name,
        color: x.color,
        ghost: x.ghost && (this.phase === 'gameover' || this.revealedGhosts.has(x.id)),
        connected: x.connected,
        isHost: x.isHost,
      })),
      settings: this.settings,
      taskProgress: { done: this.tasks.filter((t) => t.done && !t.fake).length, total: this.tasks.filter((t) => !t.fake).length },
      sessionEndsAt: this.sessionEndsAt,
      alarmFixStation: this.alarmFixStation,
      hackWindowUntil: this.hackWindowUntil,
      hackUntil: this.hackUntil && this.hackUntil > now ? this.hackUntil : null,
      nextHackWindowAt: this.phase === 'playing' ? this.nextHackWindowAt : null,
    };
  }

  backToLobby(byId: string): void {
    if (byId !== this.hostId) throw new Error('ONLY_HOST');
    if (this.phase === 'lobby') throw new Error('ONLY_IN_LOBBY');
    this.clearTimers();
    this.phase = 'lobby';
    this.tasks = [];
    this.votes.clear();
    this.voteResult = null;
    this.meetingReason = null;
    this.winner = null;
    this.winReason = null;
    this.alarmFixStation = null;
    this.hackWindowUntil = null;
    this.hackUntil = null;
    this.nextHackWindowAt = null;
    this.tagReadyAt.clear();
    this.pendingTags.clear();
    this.emergencyUsed.clear();
    this.meetingCooldownUntil = 0;
    this.sabotageReadyAt = 0;
    this.corpses = [];
    this.revealedGhosts = new Set();
    this.visits = [];
    this.vitalsUsed = 0;
    this.guardUsed = 0;
    this.engineerUsed = 0;
    this.executionerTargetId = null;
    this.stats = [];
    this.sessionEndsAt = null;
    this.discussionEndsAt = null;
    this.votingEndsAt = null;
    for (const p of this.players) {
      p.role = null;
      p.special = null;
      p.ghost = false;
    }
  }

  shield(byId: string, targetId: string): void {
    const doctor = this.players.find((p) => p.id === byId);
    if (!doctor || doctor.special !== 'doctor' || doctor.ghost) throw new Error('NOT_DOCTOR');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (this.shieldUsed) throw new Error('SHIELD_USED');
    const target = this.players.find((p) => p.id === targetId);
    if (!target || target.ghost) throw new Error('INVALID_TARGET');
    this.shieldUsed = true;
    this.shieldTargetId = targetId;
  }

  sheriffShoot(byId: string, targetId: string): void {
    const sheriff = this.players.find((p) => p.id === byId);
    if (!sheriff || sheriff.special !== 'sheriff' || sheriff.ghost) throw new Error('NOT_SHERIFF');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (this.sheriffShotUsed) throw new Error('ALREADY_SHOT');
    const target = this.players.find((p) => p.id === targetId);
    if (!target || target.ghost || target.id === byId || target.role === 'jester') throw new Error('INVALID_TARGET');
    this.sheriffShotUsed = true;
    if (target.role === 'impostor') {
      target.ghost = true;
      this.corpses.push({ playerId: target.id, stationId: target.lastStationId ?? null });
      this.recordStat('shot_hit', sheriff.name, target.name, target.lastStationId ?? null);
      this.noisemakerAlert(target);
      if (this.aliveImpostors().length === 0) {
        this.finish('crew', 'shot');
        return;
      }
      this.meetingReason = 'shot';
      this.beginDiscussion();
      return;
    }
    sheriff.ghost = true;
    this.corpses.push({ playerId: sheriff.id, stationId: sheriff.lastStationId ?? null });
    this.recordStat('shot_miss', sheriff.name, target.name, null);
    if (this.checkWin()) return;
    this.meetingReason = 'tag';
    this.beginDiscussion();
  }

  confirmTag(playerId: string): void {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || p.ghost || this.phase !== 'playing' || !this.pendingTags.has(playerId)) throw new Error('NOT_TAGGED');
    const byId = this.pendingTags.get(playerId)!;
    this.pendingTags.delete(playerId);
    p.ghost = true;
    this.corpses.push({ playerId: p.id, stationId: p.lastStationId ?? null });
    this.recordStat('tag', this.players.find((x) => x.id === byId)?.name ?? '?', p.name, p.lastStationId ?? null);
    this.noisemakerAlert(p);
    if (this.checkWin()) return;
    this.meetingReason = 'tag';
    this.beginDiscussion();
  }

  denyTag(playerId: string): void {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || p.ghost || this.phase !== 'playing' || !this.pendingTags.has(playerId)) throw new Error('NOT_TAGGED');
    const byId = this.pendingTags.get(playerId)!;
    this.pendingTags.delete(playerId);
    this.io.to(byId).emit('tag:denied');
  }

  callMeeting(byId: string, reason: MeetingReason): void {
    if (reason === 'report') throw new Error('NO_BODY');
    const p = this.players.find((x) => x.id === byId);
    if (!p || p.ghost) throw new Error('GHOST_CANNOT_CALL');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (Date.now() < this.meetingCooldownUntil) throw new Error('MEETING_COOLDOWN');
    if (reason === 'emergency') {
      if (this.emergencyUsed.has(byId)) throw new Error('NO_EMERGENCY_LEFT');
      this.emergencyUsed.add(byId);
    }
    this.meetingReason = reason;
    this.beginDiscussion();
  }

  reportBody(byId: string, stationCodeStr: string): void {
    const p = this.players.find((x) => x.id === byId);
    if (!p || p.ghost) throw new Error('GHOST_CANNOT_CALL');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (Date.now() < this.meetingCooldownUntil) throw new Error('MEETING_COOLDOWN');
    const stationId = this.parseStation(stationCodeStr);
    let idx = this.corpses.findIndex((c) => c.stationId === stationId);
    if (idx === -1) idx = this.corpses.findIndex((c) => c.stationId === null);
    if (idx === -1) throw new Error('NO_BODY');
    this.corpses.splice(idx, 1);
    this.meetingReason = 'report';
    this.beginDiscussion();
  }

  useEngineerFix(playerId: string): void {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || p.special !== 'engineer' || p.ghost) throw new Error('NOT_ENGINEER');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (this.engineerUsed >= 1) throw new Error('NO_ENGINEER_LEFT');
    const now = Date.now();
    const hasLocked = this.tasks.some((t) => t.lockedUntil && t.lockedUntil > now);
    if (!this.alarmFixStation && !hasLocked) throw new Error('NOTHING_TO_FIX');
    this.engineerUsed++;
    this.alarmFixStation = null;
    for (const t of this.tasks) {
      if (t.lockedUntil && t.lockedUntil > now) t.lockedUntil = null;
    }
  }

  useVitals(playerId: string): { alive: string[]; dead: string[] } {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || p.special !== 'scientist' || p.ghost) throw new Error('NOT_SCIENTIST');
    if (this.phase !== 'playing') throw new Error('NOT_PLAYING');
    if (this.vitalsUsed >= 3) throw new Error('NO_VITALS_LEFT');
    this.vitalsUsed++;
    return {
      alive: this.players.filter((x) => !x.ghost).map((x) => x.name),
      dead: this.players.filter((x) => x.ghost).map((x) => x.name),
    };
  }

  private beginDiscussion(): void {
    this.phase = 'meeting';
    this.votes.clear();
    this.voteResult = null;
    this.votingEndsAt = null;
    this.shieldTargetId = null;
    this.pendingTags.clear();
    this.discussionEndsAt = Date.now() + this.settings.discussionSeconds * 1000;
    this.timers.push(setTimeout(() => this.beginVoting(), this.settings.discussionSeconds * 1000 + 100));
  }

  skipDiscussion(byId: string): void {
    const p = this.players.find((x) => x.id === byId);
    if (!p || p.ghost || this.phase !== 'meeting') throw new Error('CANNOT_SKIP');
    this.beginVoting();
  }

  private beginVoting(): void {
    if (this.phase !== 'meeting') return;
    this.phase = 'voting';
    this.discussionEndsAt = null;
    this.votes.clear();
    this.votingEndsAt = Date.now() + this.settings.votingSeconds * 1000;
    this.timers.push(setTimeout(() => this.resolveVote(), this.settings.votingSeconds * 1000 + 100));
  }

  castVote(byId: string, targetId: string | null): void {
    const p = this.players.find((x) => x.id === byId);
    if (!p || p.ghost) throw new Error('GHOST_CANNOT_VOTE');
    if (this.phase !== 'voting') throw new Error('NOT_VOTING');
    if (targetId !== null && !this.players.some((x) => x.id === targetId && !x.ghost)) throw new Error('INVALID_TARGET');
    if (this.votes.has(byId)) throw new Error('ALREADY_VOTED');
    this.votes.set(byId, targetId);
    if (this.votes.size >= this.alivePlayers().length) this.resolveVote();
  }

  private resolveVote(): void {
    if (this.phase !== 'voting') return;
    const tally: VoteTally = [];
    const counts = new Map<string | null, number>();
    for (const target of this.votes.values()) counts.set(target, (counts.get(target) ?? 0) + 1);
    for (const [playerId, count] of counts) tally.push({ playerId, count });
    tally.sort((a, b) => b.count - a.count);

    let ejected: string | null = null;
    let ejectedRole: Role | null = null;
    const top = tally[0];
    if (top && top.playerId !== null && (tally.length === 1 || top.count > tally[1].count)) {
      ejected = top.playerId;
      const p = this.players.find((x) => x.id === ejected);
      if (p) {
        p.ghost = true;
        ejectedRole = this.settings.confirmEjects ? p.role : null;
        this.recordStat('eject', '', p.name, null);
      }
    }
    this.voteResult = { ejected, ejectedRole, tally };
    if (ejected) {
      const p = this.players.find((x) => x.id === ejected);
      if (p?.role === 'jester') {
        this.finish('jester', 'jester_voted');
        return;
      }
      if (ejected === this.executionerTargetId) {
        this.finish('executioner', 'executioner_target');
        return;
      }
    }
    this.phase = 'playing';
    this.meetingReason = null;
    this.votingEndsAt = null;
    this.meetingCooldownUntil = Date.now() + MEETING_COOLDOWN_MS;
    for (const p of this.players) {
      if (p.ghost) this.revealedGhosts.add(p.id);
    }
    this.sessionEndsAt = this.sessionEndsAt ?? Date.now() + this.settings.sessionSeconds * 1000;

    if (ejected && this.aliveImpostors().length === 0) {
      this.finish('crew', 'ejected');
      return;
    }
    if (this.checkSessionExpiry()) return;
    this.scheduleSessionEnd();
    this.checkWin();
  }

  updateSettings(byId: string, patch: Partial<GameSettings>): void {
    if (byId !== this.hostId) throw new Error('ONLY_HOST');
    if (this.phase !== 'lobby') throw new Error('ONLY_IN_LOBBY');
    const limits: Partial<Record<keyof GameSettings, [number, number]>> = {
      impostorCount: [1, 4],
      tasksPerCrew: [1, 10],
      coopTasks: [0, 3],
      commonTasks: [0, 2],
      sessionSeconds: [60, 7200],
      discussionSeconds: [15, 600],
      votingSeconds: [15, 300],
      killCooldownSeconds: [0, 300],
    };
    for (const key of Object.keys(limits) as (keyof GameSettings)[]) {
      const value = patch[key];
      const [min, max] = limits[key]!;
      if (typeof value === 'number' && Number.isFinite(value)) {
        (this.settings[key] as number) = Math.max(min, Math.min(max, Math.floor(value)));
      }
    }
    if (Array.isArray(patch.enabledSpecials)) {
      this.settings.enabledSpecials = patch.enabledSpecials.filter((x) => OPTIONAL_ROLES.includes(x));
    }
    if (Array.isArray(patch.customTasks)) {
      this.settings.customTasks = patch.customTasks
        .map((x) => String(x).trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 20);
    }
    if (Array.isArray(patch.stationNames)) {
      const names = patch.stationNames.map((x) => String(x ?? '').trim().slice(0, 30));
      this.settings.stationNames = STATIONS.map((_, i) => names[i] ?? '');
    }
    if (typeof patch.confirmEjects === 'boolean') {
      this.settings.confirmEjects = patch.confirmEjects;
    }
  }

  view(forId: string): RoomView {
    const p = this.players.find((x) => x.id === forId);
    const isImpostor = p?.role === 'impostor';
    const now = Date.now();
    return {
      code: this.code,
      phase: this.phase,
      players: this.players.map((x) => ({
        ...x,
        role:
          this.phase === 'lobby' || this.phase === 'gameover' || x.id === forId || (isImpostor && x.role === 'impostor')
            ? x.role
            : null,
        special: this.phase === 'lobby' || this.phase === 'gameover' || x.id === forId ? x.special : null,
      })),
      hostId: this.hostId,
      settings: this.settings,
      you: {
        id: forId,
        role: p?.role ?? null,
        special: p?.special ?? null,
        ghost: p?.ghost ?? false,
        tasks: this.tasks.filter((t) => t.assignedTo === forId || t.partnerId === forId),
        sabotageAvailable:
          isImpostor && this.phase === 'playing' && !this.alarmFixStation ? ['alarm', 'lock'] : [],
        canVote: !!p && !p.ghost && this.phase === 'voting',
        canShield:
          p?.special === 'doctor' && !p.ghost && this.phase === 'playing' && !this.shieldUsed,
        canShoot:
          p?.special === 'sheriff' && !p.ghost && this.phase === 'playing' && !this.sheriffShotUsed,
        canVitals: p?.special === 'scientist' && !p.ghost && this.phase === 'playing' && this.vitalsUsed < 3,
        vitalsLeft: p?.special === 'scientist' ? Math.max(0, 3 - this.vitalsUsed) : 0,
        canGuard: p?.special === 'guard' && !p.ghost && this.phase === 'playing' && this.guardUsed < 1,
        guardLeft: p?.special === 'guard' ? Math.max(0, 1 - this.guardUsed) : 0,
        canEngineer: p?.special === 'engineer' && !p.ghost && this.phase === 'playing' && this.engineerUsed < 1,
        engineerLeft: p?.special === 'engineer' ? Math.max(0, 1 - this.engineerUsed) : 0,
        executionerTarget: p?.role === 'executioner' ? this.executionerTargetId : null,
        shieldTargetId: p?.special === 'doctor' ? this.shieldTargetId : null,
        hackCode: isImpostor ? this.hackCode : null,
        tagReadyAt: isImpostor ? this.tagReadyAt.get(forId) ?? null : null,
        sabotageReadyAt: isImpostor ? this.sabotageReadyAt || null : null,
      },
      stationLabels: STATIONS.map((s) => s.label),
      taskProgress: { done: this.tasks.filter((t) => t.done && !t.fake).length, total: this.tasks.filter((t) => !t.fake).length },
      yourToken: this.tokenFor(forId),
      meeting: this.meetingReason
        ? {
            reason: this.meetingReason,
            discussionEndsAt: this.discussionEndsAt,
            votingEndsAt: this.votingEndsAt,
            votedPlayerIds: this.phase === 'voting' ? [...this.votes.keys()] : [],
          }
        : null,
      voteResult: this.voteResult,
      alarmFixStation: this.alarmFixStation,
      hackWindowUntil: isImpostor ? this.hackWindowUntil : null,
      hackUntil: this.hackUntil && this.hackUntil > now ? this.hackUntil : null,
      nextHackWindowAt: this.phase === 'playing' && isImpostor ? this.nextHackWindowAt : null,
      winner: this.winner,
      winReason: this.winReason,
      sessionEndsAt: this.phase === 'playing' ? this.sessionEndsAt : null,
      stats: this.phase === 'gameover' ? this.stats : [],
    };
  }
}

export class GameManager {
  private rooms = new Map<string, Room>();
  private tokenRooms = new Map<string, string>();

  constructor(private io: Server) {}

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  track(token: string, code: string): void {
    this.tokenRooms.set(token, code);
  }

  resume(token: string): Room | undefined {
    return this.rooms.get(this.tokenRooms.get(token) ?? '');
  }

  create(): Room {
    let code = makeCode();
    while (this.rooms.has(code)) code = makeCode();
    const room = new Room(this.io, code);
    room.onEmpty = () => this.destroy(room.code);
    this.rooms.set(code, room);
    return room;
  }

  destroy(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    room.close();
    for (const token of room.tokens.keys()) {
      this.tokenRooms.delete(token);
    }
    this.rooms.delete(code);
    this.io.to(code).emit('room:close');
  }

  closeIfEmpty(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    if (room.players.length === 0) this.destroy(code);
  }
}

export function broadcast(io: Server, room: Room): void {
  room.reassignOrphanTasks();
  for (const player of room.players) {
    if (player.connected) io.to(player.id).emit('room:update', room.view(player.id));
  }
  io.to(`${room.code}:host`).emit('host:update', room.hostView());
}

export function registerGameHandlers(io: Server): void {
  const manager = new GameManager(io);

  io.on('connection', (socket: Socket) => {
    let room: Room | null = null;

    const respond = (cb: ((res: unknown) => void) | undefined, fn: () => void) => {
      try {
        if (room) room.touchPlayer(socket.id);
        fn();
        if (room) broadcast(io, room);
        cb?.({ ok: true, data: room ? room.view(socket.id) : null });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'UNKNOWN_ERROR';
        cb?.({ ok: false, error: message });
      }
    };

    socket.on('host:create', (cb) => {
      const target = manager.create();
      target.hostId = socket.id;
      target.hostToken = randomUUID();
      socket.join(target.code);
      socket.join(`${target.code}:host`);
      socket.data.hostCode = target.code;
      cb?.({ ok: true, data: { code: target.code, hostToken: target.hostToken } });
    });

    socket.on('room:resume', (token, cb) =>
      respond(cb, () => {
        const target = manager.resume(String(token ?? ''));
        if (!target) throw new Error('ROOM_NOT_FOUND');
        const player = target.resumeByToken(String(token), socket.id);
        if (!player) throw new Error('ROOM_NOT_FOUND');
        room = target;
        socket.join(target.code);
      }),
    );

    socket.on('room:join', (code, name, cb) =>
      respond(cb, () => {
        const target = manager.get(String(code ?? '').toUpperCase());
        if (!target) throw new Error('ROOM_NOT_FOUND');
        const cleanName = String(name ?? '').trim().slice(0, 20) || 'Player';
        if (target.phase !== 'lobby') {
          target.reattach(cleanName, socket.id);
          room = target;
          socket.join(target.code);
          return;
        }
        if (target.players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase() && p.connected)) {
          throw new Error('NAME_TAKEN');
        }
        room = target;
        socket.join(target.code);
        const token = target.addPlayer(socket.id, cleanName, false);
        manager.track(token, target.code);
      }),
    );

    socket.on('settings:update', (patch, cb) => {
      const target = room ?? manager.get(socket.data.hostCode ?? '');
      if (!target) {
        cb?.({ ok: false, error: 'NO_ROOM' });
        return;
      }
      try {
        target.updateSettings(socket.id, patch ?? {});
        broadcast(io, target);
        cb?.({ ok: true, data: target.hostView() });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' });
      }
    });

    socket.on('game:start', (cb) => {
      const target = room ?? manager.get(socket.data.hostCode ?? '');
      if (!target) {
        cb?.({ ok: false, error: 'NO_ROOM' });
        return;
      }
      try {
        if (socket.id !== target.hostId) throw new Error('ONLY_HOST');
        if (target.players.length < 3) throw new Error('NEED_3_PLAYERS');
        target.start();
        broadcast(io, target);
        cb?.({ ok: true, data: target.hostView() });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' });
      }
    });

    socket.on('task:complete', (taskId, stationCodeStr, cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.completeTask(socket.id, String(taskId), String(stationCodeStr));
      }),
    );

    socket.on('sabotage:fix', (code, cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.fixAlarm(socket.id, String(code));
      }),
    );

    socket.on('hack:press', (code, cb) => {
      const target = room ?? manager.get(socket.data.hostCode ?? '');
      if (!target) {
        cb?.({ ok: false, error: 'NO_ROOM' });
        return;
      }
      try {
        target.assertImpostor(socket.id);
        const impostor = target.players.find((p) => p.id === socket.id);
        if (impostor?.ghost) throw new Error('GHOST_CANNOT_HACK');
        target.pressHack(String(code));
        broadcast(io, target);
        cb?.({ ok: true, data: target.hostView() });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' });
      }
    });

    socket.on('hack:fix', (cb) => {
      const target = room ?? manager.get(socket.data.hostCode ?? '');
      if (!target) {
        cb?.({ ok: false, error: 'NO_ROOM' });
        return;
      }
      try {
        if (socket.id === target.hostId) target.fixHackByHost();
        else target.fixHack(socket.id);
        broadcast(io, target);
        cb?.({ ok: true, data: target.view(socket.id) });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' });
      }
    });

    socket.on('host:attach', (code, hostToken, cb) => {
      const target = manager.get(String(code ?? '').toUpperCase());
      if (!target) {
        cb?.({ ok: false, error: 'ROOM_NOT_FOUND' });
        return;
      }
      if (!!hostToken && hostToken === target.hostToken) {
        target.hostId = socket.id;
        socket.data.hostCode = target.code;
      }
      socket.join(target.code);
      socket.join(`${target.code}:host`);
      cb?.({ ok: true, data: target.hostView() });
    });

    socket.on('game:lobby', (cb) => {
      const target = room ?? manager.get(socket.data.hostCode ?? '');
      if (!target) {
        cb?.({ ok: false, error: 'NO_ROOM' });
        return;
      }
      try {
        target.backToLobby(socket.id);
        broadcast(io, target);
        cb?.({ ok: true, data: target.hostView() });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' });
      }
    });

    socket.on('sabotage:trigger', (type, cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.sabotage(type === 'lock' ? 'lock' : 'alarm', socket.id);
      }),
    );

    socket.on('tag:player', (targetId, cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.tagImpostorAction(socket.id, String(targetId));
      }),
    );

    socket.on('tag:confirm', (cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.confirmTag(socket.id);
      }),
    );

    socket.on('tag:deny', (cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.denyTag(socket.id);
      }),
    );

    socket.on('shield:player', (targetId, cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.shield(socket.id, String(targetId));
      }),
    );

    socket.on('sheriff:shoot', (targetId, cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.sheriffShoot(socket.id, String(targetId));
      }),
    );

    socket.on('meeting:call', (reason, arg, cb) => {
      if (typeof arg === 'function') cb = arg;
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        if (reason === 'report') room.reportBody(socket.id, String(arg ?? ''));
        else room.callMeeting(socket.id, 'emergency');
      });
    });

    socket.on('guard:log', (cb) => {
      if (!room) {
        cb?.({ ok: false, error: 'NO_ROOM' });
        return;
      }
      try {
        const data = room.useGuardLog(socket.id);
        broadcast(io, room);
        cb?.({ ok: true, data });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' });
      }
    });

    socket.on('vitals:check', (cb) => {
      if (!room) {
        cb?.({ ok: false, error: 'NO_ROOM' });
        return;
      }
      try {
        const data = room.useVitals(socket.id);
        broadcast(io, room);
        cb?.({ ok: true, data });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' });
      }
    });

    socket.on('engineer:fix', (cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.useEngineerFix(socket.id);
      }),
    );

    socket.on('meeting:vote', (targetId, cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.castVote(socket.id, targetId === null ? null : String(targetId));
      }),
    );

    socket.on('meeting:skipDiscussion', (cb) =>
      respond(cb, () => {
        if (!room) throw new Error('NO_ROOM');
        room.skipDiscussion(socket.id);
      }),
    );

    socket.on('room:leave', () => {
      if (room) {
        socket.leave(room.code);
        room.removePlayer(socket.id);
        broadcast(io, room);
      }
    });

    socket.on('player:ping', () => {
      if (room && room.touchPlayer(socket.id)) broadcast(io, room);
    });

    socket.on('disconnect', () => {
      if (room) {
        room.markDisconnected(socket.id);
        broadcast(io, room);
      }
    });
  });
}
