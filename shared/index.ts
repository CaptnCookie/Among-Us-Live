export type Lang = 'en' | 'de';

export type Role = 'crew' | 'impostor' | 'jester' | 'executioner';
export type Special = 'doctor' | 'sheriff' | 'scientist' | 'guard' | 'engineer' | 'noisemaker';
export type OptionalRole = Special | 'jester' | 'executioner';
export type Winner = Role;
export const OPTIONAL_ROLES: OptionalRole[] = [
  'jester',
  'executioner',
  'doctor',
  'sheriff',
  'scientist',
  'guard',
  'engineer',
  'noisemaker',
];

export type PlayerState = {
  id: string;
  name: string;
  isHost: boolean;
  role: Role | null;
  special: Special | null;
  ghost: boolean;
  connected: boolean;
  color: number;
  disconnectedAt: number | null;
  lastSeen: number;
  lastStationId?: string | null;
};

export type Station = {
  id: string;
  label: string;
};

export type Task = {
  id: string;
  stationId: string;
  text: Record<Lang, string>;
  assignedTo: string | null;
  done: boolean;
  lockedUntil: number | null;
  fake?: boolean;
  coop?: boolean;
  partnerId?: string;
  scannedBy?: string[];
  common?: boolean;
};

export type GamePhase = 'lobby' | 'playing' | 'meeting' | 'voting' | 'gameover';

export type SabotageType = 'alarm' | 'lock';

export type MeetingReason = 'report' | 'emergency' | 'tag' | 'shot';

export type VoteTally = { playerId: string | null; count: number }[];

export type WinReason = 'tasks' | 'impostors_equal' | 'timer' | 'ejected' | 'shot' | 'jester_voted' | 'executioner_target';

export type GameStat = { type: string; by: string; target: string; stationId: string | null; at: number };

export type GameSettings = {
  impostorCount: number;
  tasksPerCrew: number;
  coopTasks: number;
  commonTasks: number;
  sessionSeconds: number;
  discussionSeconds: number;
  votingSeconds: number;
  killCooldownSeconds: number;
  enabledSpecials: OptionalRole[];
  customTasks: string[];
  stationNames: string[];
  confirmEjects: boolean;
};

export const HEARTBEAT_TIMEOUT_MS = 45_000;
export const LOBBY_KICK_MS = 60_000;

export type HostView = {
  code: string;
  phase: GamePhase;
  players: { id: string; name: string; color: number; ghost: boolean; connected: boolean; isHost: boolean }[];
  settings: GameSettings;
  taskProgress: { done: number; total: number };
  sessionEndsAt: number | null;
  alarmFixStation: string | null;
  hackWindowUntil: number | null;
  hackUntil: number | null;
  nextHackWindowAt: number | null;
};

export type RoomView = {
  code: string;
  phase: GamePhase;
  players: PlayerState[];
  hostId: string;
  settings: GameSettings;
  you: {
    id: string;
    role: Role | null;
    special: Special | null;
    ghost: boolean;
    tasks: Task[];
    sabotageAvailable: SabotageType[];
    canVote: boolean;
    canShield: boolean;
    canShoot: boolean;
    canVitals: boolean;
    vitalsLeft: number;
    canGuard: boolean;
    guardLeft: number;
    canEngineer: boolean;
    engineerLeft: number;
    executionerTarget: string | null;
    shieldTargetId: string | null;
    hackCode: string | null;
    tagReadyAt: number | null;
    sabotageReadyAt: number | null;
  };
  stationLabels: string[];
  taskProgress: { done: number; total: number };
  stats: GameStat[];
  yourToken: string | null;
  meeting: {
    reason: MeetingReason;
    discussionEndsAt: number | null;
    votingEndsAt: number | null;
    votedPlayerIds: string[];
  } | null;
  voteResult: { ejected: string | null; ejectedRole: Role | null; tally: VoteTally } | null;
  alarmFixStation: string | null;
  hackWindowUntil: number | null;
  hackUntil: number | null;
  nextHackWindowAt: number | null;
  winner: Winner | null;
  winReason: WinReason | null;
  sessionEndsAt: number | null;
};

export type ClientToServer = {
  'host:create': (cb?: (res: Ok<{ code: string; hostToken: string }>) => void) => void;
  'room:join': (code: string, name: string, cb: (res: Ok<RoomView>) => void) => void;
  'room:leave': () => void;
  'room:resume': (token: string, cb: (res: Ok<RoomView>) => void) => void;
  'settings:update': (patch: Partial<GameSettings>, cb?: (res: Ok<RoomView>) => void) => void;
  'game:start': (cb?: (res: Ok<RoomView>) => void) => void;
  'task:complete': (taskId: string, stationCode: string, cb?: (res: Ok<RoomView>) => void) => void;
  'sabotage:trigger': (type: SabotageType, cb?: (res: Ok<RoomView>) => void) => void;
  'sabotage:fix': (stationCode: string, cb?: (res: Ok<RoomView>) => void) => void;
  'hack:press': (code: string, cb?: (res: Ok<RoomView>) => void) => void;
  'hack:fix': (cb?: (res: Ok<RoomView>) => void) => void;
  'host:attach': (code: string, hostToken: string | null, cb?: (res: Ok<HostView>) => void) => void;
  'game:lobby': (cb?: (res: Ok<RoomView>) => void) => void;
  'tag:player': (targetId: string, cb?: (res: Ok<RoomView>) => void) => void;
  'tag:confirm': (cb?: (res: Ok<RoomView>) => void) => void;
  'shield:player': (targetId: string, cb?: (res: Ok<RoomView>) => void) => void;
  'sheriff:shoot': (targetId: string, cb?: (res: Ok<RoomView>) => void) => void;
  'meeting:call': (reason: MeetingReason, cb?: (res: Ok<RoomView>) => void) => void;
  'meeting:vote': (targetId: string | null, cb?: (res: Ok<RoomView>) => void) => void;
  'meeting:skipDiscussion': (cb?: (res: Ok<RoomView>) => void) => void;
};

export type ServerToClient = {
  'room:update': (view: RoomView) => void;
  'room:close': () => void;
  'tagged:you': () => void;
  'tag:blocked': () => void;
  'alarm': (until: number) => void;
  'noisemaker:alert': (data: { playerId: string; name: string; stationId: string | null }) => void;
  'error': (message: string) => void;
};

export type Ok<T> = { ok: true; data: T } | { ok: false; error: string };

export const DEFAULT_SETTINGS: GameSettings = {
  impostorCount: 1,
  tasksPerCrew: 4,
  coopTasks: 1,
  commonTasks: 1,
  sessionSeconds: 12 * 60,
  discussionSeconds: 120,
  votingSeconds: 45,
  killCooldownSeconds: 30,
  enabledSpecials: [],
  customTasks: [],
  stationNames: ['','','','','','','',''],
  confirmEjects: true,
};

export const STATIONS: Station[] = 'ABCDEFGH'.split('').map((label) => ({ id: label, label }));

export const QR_PREFIX = 'AUL';

export function stationCode(stationId: string): string {
  return `${QR_PREFIX}:${stationId}`;
}

export function stationLabel(settings: GameSettings, stationId: string): string {
  const i = STATIONS.findIndex((s) => s.id === stationId);
  const custom = i >= 0 ? (settings.stationNames?.[i] ?? '').trim() : '';
  return custom || stationId;
}
