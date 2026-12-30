// Shapes of the games API between the server and the Mini Apps (ADR 0009). Types and tiny pure
// helpers with no dependencies, so the Mini Apps don't depend on the server's packages.
import type { BotLevel, Mode, Seat } from './engine';

export interface SessionResponse {
  supabaseUrl: string;
  publishableKey: string;
  /** Supabase JWT for Realtime only; moves still go through the API. */
  token: string;
  /** Unix seconds. */
  expiresAt: number;
}

export interface SnapshotPlayer {
  seat: Seat;
  kind: 'human' | 'bot';
  displayName: string;
}

/** A competitive game's time control: Fischer, in milliseconds (ADR 0019). */
export interface TimeControl {
  baseMs: number;
  incrementMs: number;
  /**
   * Only for a game whose engine has `timeout`: running out of time is a rule of the game, not a
   * loss, and both clocks gain this much (ADR 0024). Absent for every other preset.
   */
  timeoutBonusMs?: number;
}

/**
 * Why a competitive game is over: its own outcome, a flag (time ran out), a lobby nobody
 * finished in time, or the usual expiry of an idle game.
 */
export type EndReason = 'outcome' | 'flag' | 'cancelled' | 'expired';

/**
 * A competitive game's clocks, as `public.game_clock` builds them (supabase/schemas/
 * 70_competitive.sql). Times are epoch milliseconds of the server's clock, never ISO strings:
 * the client only does arithmetic with them (see `remainingMs` in `@xesmona/games/clock`).
 */
export interface ClockSnapshot {
  timeControl: TimeControl;
  /** Each seat's time left at `since`; the base until the game starts. */
  ms: [number, number];
  /** The seat whose clock runs, or null (lobby, game over). */
  runningSeat: Seat | null;
  /**
   * When `runningSeat`'s clock started; ahead of now during the 3 s start countdown and, in Cap
   * Football, the replay of the last move (ADR 0024).
   */
  since: number | null;
  /**
   * Why `since` was last set ahead: `'start'` for the start countdown, `'replay'` for the replay
   * of the last move. Meaningful only while `since` is ahead; null when it wasn't set ahead.
   */
  pause: 'start' | 'replay' | null;
  /** The lobby before the clocks start: who is ready, and when it is cancelled. */
  lobby: { ready: Seat[]; deadline: number } | null;
  endReason: EndReason | null;
}

export interface GameSnapshot<State> {
  id: string;
  gameType: string;
  /**
   * 'lobby': a competitive game waiting for both players to tap "Ready" (ADR 0019).
   * 'expired': abandoned, with no winner (ADR 0010).
   */
  status: 'waiting' | 'lobby' | 'playing' | 'finished' | 'expired';
  mode: Mode | null;
  botLevel: BotLevel | null;
  version: number;
  round: number;
  /** The state, or for a game with hidden information the caller's view of it (ADR 0016). */
  state: State;
  result: 'win' | 'draw' | null;
  winnerSeat: Seat | null;
  players: SnapshotPlayer[];
  /** The caller's seat, or null when they don't play this game (read only). */
  you: Seat | null;
  /** Null for a casual game. */
  clock: ClockSnapshot | null;
}

/** `GET /api/games/lookup/:id`: any game type; the Mini App picks its screen by `gameType`. */
export type GameLookup = GameSnapshot<unknown>;

/**
 * Payload of the Realtime `game` broadcast (supabase/schemas/30_realtime.sql). `state` is null
 * for games with hidden information: the client fetches its own view instead (ADR 0016).
 */
export interface GameBroadcast<State> {
  version: number;
  state: State | null;
  status: GameSnapshot<State>['status'];
  result: GameSnapshot<State>['result'];
  winner_seat: Seat | null;
  round: number;
  mode: Mode | null;
  /** Not secret, so sent for games with hidden information too. Null for a casual game. */
  clock: ClockSnapshot | null;
}

export interface MoveRequest {
  /** The version the client saw; a stale one gets 409. */
  version: number;
  /**
   * The round the client saw. A move either seat may make in any order isn't refused for an old
   * version (ADR 0014), but it must not land in a rematch: resigning late would lose the new game.
   * Optional for pages opened before it existed.
   */
  round?: number;
  move: unknown;
}

export type ApiErrorCode =
  | 'missing_init_data'
  | 'invalid_hash'
  | 'missing_hash'
  | 'expired'
  | 'invalid_payload'
  | 'not_found'
  | 'not_player'
  | 'stale'
  | 'not_playing'
  | 'invalid_move'
  | 'not_your_turn'
  | 'realtime_unavailable'
  // Competitive mode (ADR 0019): a move during the start countdown, a move that came after the
  // time ran out, and "Ready" outside a lobby (or a setup move after its deadline). Where running
  // out of time is a rule of the game, a late move gets `timed_out` instead (ADR 0024).
  | 'not_started'
  | 'flagged'
  | 'timed_out'
  | 'not_in_lobby'
  // The admin metrics (ADR 0020): the user isn't in BOT_<ID>_ADMIN_IDS.
  | 'not_admin';

/** The periods the admin metrics panel offers, in days (ADR 0020). */
export const ADMIN_PERIODS = [7, 30, 90] as const;
export type AdminPeriodDays = (typeof ADMIN_PERIODS)[number];

/** A count in the period and in the previous period of the same length. */
export interface PeriodCount {
  current: number;
  previous: number;
}

/**
 * `GET /admin/metrics?days=` (ADR 0020): aggregates only, never names or ids. Built by
 * `public.admin_metrics` (supabase/schemas/80_admin_metrics.sql): change both together. Counts
 * are of the period unless said otherwise; weeks and days are in UTC.
 */
export interface AdminMetrics {
  /** `from` and `to` are ISO timestamps; the period is `[from, to)`. */
  period: { days: number; from: string; to: string };
  totals: {
    /** Distinct people with a move. */
    activePlayers: PeriodCount;
    /** Distinct groups (chat id < 0) with a move; `@bot` games don't say their chat. */
    activeGroups: PeriodCount;
    /** Games created with a mode set (someone joined, or vs bot). */
    gamesStarted: PeriodCount;
    /** Users first seen by the bots. */
    newUsers: PeriodCount;
  };
  /** Started games per game type, most played first; types with no games are left out. */
  byGame: { gameType: string; pvp: number; vsBot: number }[];
  /** Where started games were posted: `@bot`, a command in a group or in a private chat. */
  origin: { inline: number; group: number; private: number };
  botLevels: { easy: number; normal: number; hard: number };
  /** Invitations posted by a command (`@bot` ones only get a row when tapped). */
  invitations: {
    total: number;
    joined: number;
    vsBot: number;
    /** Expired with nobody joining. */
    unanswered: number;
    /** Still open. */
    waiting: number;
  };
  /** Started games by status; `playing` includes competitive lobbies. */
  completion: { finished: number; expired: number; playing: number };
  /** Competitive games by how they ended; `open` hasn't ended. */
  competitive: Record<EndReason | 'open', number>;
  /** All users by Telegram `language_code` (`unknown` when missing), all time. */
  languages: { language: string; users: number }[];
  /** The last 12 ISO weeks, oldest first; `week` is its Monday, `YYYY-MM-DD`. */
  weeklyPlayers: { week: string; players: number }[];
}

/**
 * 409 for a move that came after the mover's time ran out (ADR 0019): it wasn't saved, and
 * `game` is the game ended on time (`flagged`) or, where running out of time is a rule of the
 * game, the game after the timeout (`timed_out`, ADR 0024), so the client can show it at once.
 */
export interface FlaggedResponse {
  code: 'flagged' | 'timed_out';
  game: GameSnapshot<unknown>;
}

/**
 * Every games API response carries the server's clock as epoch milliseconds, for the Mini App
 * to measure how far its own clock is off (ADR 0019; `skewSample` in `@xesmona/games/clock`).
 */
export const SERVER_TIME_HEADER = 'Server-Time';

/** A game id as Postgres returns it: a lowercase UUID with dashes. */
const GAME_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A game id in callback_data and `startapp`: 32 lowercase hex chars (ADR 0006, ADR 0007). */
const GAME_ID_HEX = /^[0-9a-f]{32}$/;

export const isGameId = (id: string) => GAME_ID.test(id);
export const isGameIdHex = (hex: string) => GAME_ID_HEX.test(hex);

/** Game ids travel as 32 hex chars (a UUID without dashes), also in `startapp` (ADR 0007). */
export const gameIdToHex = (id: string) => id.replaceAll('-', '');

export function gameIdFromHex(hex: string): string {
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
