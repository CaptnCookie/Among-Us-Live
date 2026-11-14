export type Lang = 'en' | 'de';

export type Role = 'crew' | 'impostor';

export type PlayerState = {
  id: string;
  name: string;
  isHost: boolean;
  role: Role | null;
  ghost: boolean;
  connected: boolean;
  color: number;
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
};

export type GamePhase = 'lobby' | 'playing' | 'meeting' | 'voting' | 'gameover';

export type SabotageType = 'alarm' | 'lock';

export type MeetingReason = 'report' | 'emergency' | 'tag';

export type VoteTally = { playerId: string | null; count: number }[];

export type WinReason = 'tasks' | 'impostors_equal' | 'timer' | 'ejected';

export type GameSettings = {
  impostorCount: number;
  tasksPerCrew: number;
  sessionSeconds: number;
  discussionSeconds: number;
  votingSeconds: number;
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
    ghost: boolean;
    tasks: Task[];
    sabotageAvailable: SabotageType[];
    canVote: boolean;
  };
  stationLabels: string[];
  taskProgress: { done: number; total: number };
  yourToken: string | null;
  meeting: {
    reason: MeetingReason;
    discussionEndsAt: number | null;
    votingEndsAt: number | null;
    votedPlayerIds: string[];
  } | null;
  voteResult: { ejected: string | null; tally: VoteTally } | null;
  alarmUntil: number | null;
  winner: Role | null;
  winReason: WinReason | null;
  sessionEndsAt: number | null;
};

export type ClientToServer = {
  'room:create': (cb: (res: Ok<RoomView>) => void) => void;
  'room:join': (code: string, name: string, cb: (res: Ok<RoomView>) => void) => void;
  'room:leave': () => void;
  'room:resume': (token: string, cb: (res: Ok<RoomView>) => void) => void;
  'settings:update': (patch: Partial<GameSettings>, cb?: (res: Ok<RoomView>) => void) => void;
  'game:start': (cb?: (res: Ok<RoomView>) => void) => void;
  'task:complete': (taskId: string, stationCode: string, cb?: (res: Ok<RoomView>) => void) => void;
  'sabotage:trigger': (type: SabotageType, cb?: (res: Ok<RoomView>) => void) => void;
  'tag:player': (targetId: string, cb?: (res: Ok<RoomView>) => void) => void;
  'tag:confirm': (cb?: (res: Ok<RoomView>) => void) => void;
  'meeting:call': (reason: MeetingReason, cb?: (res: Ok<RoomView>) => void) => void;
  'meeting:vote': (targetId: string | null, cb?: (res: Ok<RoomView>) => void) => void;
  'meeting:skipDiscussion': (cb?: (res: Ok<RoomView>) => void) => void;
};

export type ServerToClient = {
  'room:update': (view: RoomView) => void;
  'room:close': () => void;
  'tagged:you': () => void;
  'alarm': (until: number) => void;
  'error': (message: string) => void;
};

export type Ok<T> = { ok: true; data: T } | { ok: false; error: string };

export const DEFAULT_SETTINGS: GameSettings = {
  impostorCount: 1,
  tasksPerCrew: 4,
  sessionSeconds: 12 * 60,
  discussionSeconds: 120,
  votingSeconds: 45,
};

export const STATIONS: Station[] = 'ABCDEFGH'.split('').map((label) => ({ id: label, label }));

export const QR_PREFIX = 'AUL';

export function stationCode(roomCode: string, stationId: string): string {
  return `${QR_PREFIX}:${roomCode}:${stationId}`;
}
