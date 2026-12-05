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

export interface GameSnapshot<State> {
  id: string;
  gameType: string;
  /** 'expired': abandoned, with no winner (ADR 0010). */
  status: 'waiting' | 'playing' | 'finished' | 'expired';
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
}

export interface MoveRequest {
  /** The version the client saw; a stale one gets 409. */
  version: number;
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
  | 'realtime_unavailable';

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
