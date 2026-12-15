// Game persistence shared by every game: rows to and from the domain types in ./model. The engine decides; the SQL functions in
// supabase/schemas/20_functions.sql make sure only one change per version is saved. A
// competitive game's clock is run by the database too (70_competitive.sql, ADR 0019): here it's
// only read, and its refusals are mapped by SQLSTATE.
import type { Database, Db, Json } from '@xesmona/contracts';
import type { BotLevel, Mode, Seat } from '@xesmona/games';
import type { ClockSnapshot, EndReason, TimeControl } from '@xesmona/games/api';
import type { User } from 'grammy/types';
import {
  BOT_PLAYER_NAME,
  displayName,
  type Game,
  type GameStatus,
  type MessageRef,
  type NewPlayer,
  type Player,
  type SavedMove,
} from './model';

type GameRow = Database['public']['Tables']['games']['Row'];
type PlayerRow = Database['public']['Tables']['game_players']['Row'];

function toPlayer(row: PlayerRow): Player {
  return {
    seat: row.seat as Seat,
    kind: row.kind as Player['kind'],
    telegramUserId: row.telegram_user_id,
    displayName: row.display_name,
  };
}

function toMessage(row: GameRow): MessageRef | null {
  if (row.inline_message_id) {
    return { inlineMessageId: row.inline_message_id, chatInstance: row.chat_instance };
  }
  if (row.chat_id !== null && row.message_id !== null) {
    return { chatId: row.chat_id, messageId: row.message_id, threadId: row.message_thread_id };
  }
  return null;
}

/**
 * `games.time_control` as stored, `{ base_ms, increment_ms }` and an optional `timeout_bonus_ms`
 * (ADR 0024): a check constraint keeps it so.
 */
function toTimeControl(json: Json): TimeControl {
  const value = json as {
    base_ms?: unknown;
    increment_ms?: unknown;
    timeout_bonus_ms?: unknown;
  } | null;
  if (typeof value?.base_ms !== 'number' || typeof value.increment_ms !== 'number') {
    throw new Error(`[games] malformed time_control: ${JSON.stringify(json)}`);
  }
  const bonus = value.timeout_bonus_ms;
  return {
    baseMs: value.base_ms,
    incrementMs: value.increment_ms,
    ...(typeof bonus === 'number' && { timeoutBonusMs: bonus }),
  };
}

/**
 * A competitive game's clock in the shape of `public.game_clock` (70_competitive.sql), which the
 * Realtime broadcast carries; clock.db.test.ts checks that both agree, so change them together.
 * Built here from the columns, so every query and function result has it without a second
 * request. `Date.parse` drops PostgREST's microseconds, as the SQL's `floor` does.
 */
function toClock(row: GameRow): ClockSnapshot | null {
  if (row.time_control === null) return null;
  const timeControl = toTimeControl(row.time_control);
  return {
    timeControl,
    ms: [row.clock_ms_0 ?? timeControl.baseMs, row.clock_ms_1 ?? timeControl.baseMs],
    runningSeat: row.clock_seat as Seat | null,
    since: row.clock_since === null ? null : Date.parse(row.clock_since),
    pause: row.clock_pause as ClockSnapshot['pause'],
    lobby:
      row.lobby_deadline === null
        ? null
        : { ready: (row.lobby_ready ?? []) as Seat[], deadline: Date.parse(row.lobby_deadline) },
    endReason: row.end_reason as EndReason | null,
  };
}

function toGame<State>(row: GameRow, players: Player[]): Game<State> {
  return {
    id: row.id,
    gameType: row.game_type,
    mode: row.mode as Mode | null,
    botLevel: row.bot_level as BotLevel | null,
    status: row.status as GameStatus,
    // Written only through this module from the engine's State.
    state: row.state as unknown as State,
    version: row.version,
    renderedVersion: row.rendered_version,
    round: row.round,
    result: row.result as Game<State>['result'],
    winnerSeat: row.winner_seat as Seat | null,
    createdBy: row.created_by,
    players: [...players].sort((a, b) => a.seat - b.seat),
    message: toMessage(row),
    clock: toClock(row),
  };
}

function fail(action: string, error: { message: string }): never {
  throw new Error(`[games] ${action} failed: ${error.message}`);
}

/** Why the database refused a change to a competitive game, one the player can be told about. */
export type Refusal = 'not_started' | 'not_in_lobby' | 'no_rematch' | 'time_up';

/**
 * The SQLSTATEs of class `XC` that are refusals (70_competitive.sql). `XC004` isn't one: it's a
 * call the server should never make, so it fails like any other error.
 */
const REFUSALS: ReadonlyMap<string, Refusal> = new Map([
  ['XC001', 'not_started'],
  ['XC002', 'not_in_lobby'],
  ['XC003', 'no_rematch'],
  ['XC005', 'time_up'],
]);

/** The database refused a change to a competitive game (ADR 0019); `code` says why. */
export class RefusedError extends Error {
  constructor(readonly code: Refusal) {
    super(`[games] refused: ${code}`);
    this.name = 'RefusedError';
  }
}

/** Throws a `RefusedError` for a known refusal; fails like `fail` for anything else. */
function refuseOrFail(action: string, error: { message: string; code?: string }): never {
  const refusal = error.code === undefined ? undefined : REFUSALS.get(error.code);
  if (refusal) throw new RefusedError(refusal);
  fail(action, error);
}

const asJson = (value: unknown) => value as Json;

/** Remembers a Telegram user's name (inline callbacks only carry the user who taps). */
export async function upsertUser(
  db: Db,
  user: {
    id: number;
    first_name: string;
    username?: string | undefined;
    language_code?: string | undefined;
  },
): Promise<void> {
  const { error } = await db.from('telegram_users').upsert({
    id: user.id,
    first_name: user.first_name,
    username: user.username ?? null,
    language_code: user.language_code ?? null,
    updated_at: new Date().toISOString(),
  });
  if (error) fail('upsertUser', error);
}

export async function getUserName(db: Db, id: number): Promise<string | undefined> {
  const { data, error } = await db
    .from('telegram_users')
    .select('first_name, username')
    .eq('id', id)
    .maybeSingle();
  if (error) fail('getUserName', error);
  return data ? displayName(data) : undefined;
}

const GAME_WITH_PLAYERS = '*, game_players(*)';

/** Loads a game of the given type (an id of another game type is "not found"). */
export async function findGame<State>(
  db: Db,
  gameType: string,
  id: string,
): Promise<Game<State> | undefined> {
  const { data, error } = await db
    .from('games')
    .select(GAME_WITH_PLAYERS)
    .eq('id', id)
    .eq('game_type', gameType)
    .maybeSingle();
  if (error) fail('findGame', error);
  return data ? toGame<State>(data, data.game_players.map(toPlayer)) : undefined;
}

/** Loads a game of any type (the render worker only knows the id). */
export async function loadGame(db: Db, id: string): Promise<Game<unknown> | undefined> {
  const { data, error } = await db
    .from('games')
    .select(GAME_WITH_PLAYERS)
    .eq('id', id)
    .maybeSingle();
  if (error) fail('loadGame', error);
  return data ? toGame<unknown>(data, data.game_players.map(toPlayer)) : undefined;
}

export async function findGameByInlineMessage<State>(
  db: Db,
  gameType: string,
  botId: string,
  inlineMessageId: string,
): Promise<Game<State> | undefined> {
  const { data, error } = await db
    .from('games')
    .select(GAME_WITH_PLAYERS)
    .eq('bot_id', botId)
    .eq('inline_message_id', inlineMessageId)
    .maybeSingle();
  if (error) fail('findGameByInlineMessage', error);
  // An inline message holds one game; if it's another type, it isn't this game's message.
  if (!data || data.game_type !== gameType) return undefined;
  return toGame<State>(data, data.game_players.map(toPlayer));
}

export interface CreateGameInput<State> {
  botId: string;
  gameType: string;
  createdBy: number;
  status: 'waiting' | 'playing';
  state: State;
  /** `statePublic(engine, state)` (ADR 0023). Required, so no caller can forget it. */
  statePublic: boolean;
  players: NewPlayer[];
  mode?: Mode;
  botLevel?: BotLevel;
  inlineMessageId?: string;
  chatInstance?: string;
}

/** Returns undefined if the inline message already has a game (two first taps at once). */
export async function createGame<State>(
  db: Db,
  input: CreateGameInput<State>,
): Promise<Game<State> | undefined> {
  const { data, error } = await db.rpc('create_game', {
    p_bot_id: input.botId,
    p_game_type: input.gameType,
    p_created_by: input.createdBy,
    p_status: input.status,
    p_state: asJson(input.state),
    p_players: asJson(
      input.players.map((p) => ({
        seat: p.seat,
        kind: p.kind,
        telegram_user_id: p.telegramUserId ?? null,
        display_name: p.displayName,
      })),
    ),
    ...(input.mode && { p_mode: input.mode }),
    ...(input.botLevel && { p_bot_level: input.botLevel }),
    ...(input.inlineMessageId && { p_inline_message_id: input.inlineMessageId }),
    ...(input.chatInstance && { p_chat_instance: input.chatInstance }),
    p_state_public: input.statePublic,
  });
  if (error) fail('createGame', error);
  return data?.id ? findGame<State>(db, input.gameType, data.id) : undefined;
}

export async function attachMessage(
  db: Db,
  gameId: string,
  chatId: number,
  messageId: number,
  threadId?: number,
): Promise<void> {
  const { error } = await db.rpc('attach_message', {
    p_game_id: gameId,
    p_chat_id: chatId,
    p_message_id: messageId,
    ...(threadId !== undefined && { p_message_thread_id: threadId }),
  });
  if (error) fail('attachMessage', error);
}

/**
 * Returns undefined when the version no longer matches (someone else changed the game). A casual
 * game starts at once. A competitive one (ADR 0019) goes to `status`: 'lobby' when both players
 * tap "Ready", or 'playing' for a game whose first phase is its lobby (`lobbyKind`).
 * `statePublic` is `statePublic(engine, state)` (ADR 0023).
 */
export async function joinGame<State>(
  db: Db,
  game: Game<State>,
  user: Pick<User, 'id' | 'first_name' | 'username'>,
  state: State,
  statePublic: boolean,
  status: 'lobby' | 'playing' = 'playing',
): Promise<Game<State> | undefined> {
  const { data, error } = await db.rpc('join_game', {
    p_game_id: game.id,
    p_expected_version: game.version,
    p_telegram_user_id: user.id,
    p_display_name: displayName(user),
    p_state: asJson(state),
    p_status: status,
    p_state_public: statePublic,
  });
  if (error) fail('joinGame', error);
  return data?.id ? findGame<State>(db, game.gameType, data.id) : undefined;
}

/** `statePublic` is `statePublic(engine, state)` (ADR 0023). */
export async function startVsBot<State>(
  db: Db,
  game: Game<State>,
  level: BotLevel,
  state: State,
  statePublic: boolean,
): Promise<Game<State> | undefined> {
  const { data, error } = await db.rpc('start_vs_bot', {
    p_game_id: game.id,
    p_expected_version: game.version,
    p_bot_level: level,
    p_bot_name: BOT_PLAYER_NAME,
    p_state: asJson(state),
    p_state_public: statePublic,
  });
  if (error) fail('startVsBot', error);
  return data?.id ? findGame<State>(db, game.gameType, data.id) : undefined;
}

export interface SaveInput<State> {
  state: State;
  /** `statePublic(engine, state)` (ADR 0023). Required, so no caller can forget it. */
  statePublic: boolean;
  status: 'playing' | 'finished';
  round: number;
  moves: SavedMove[];
  result?: 'win' | 'draw';
  winnerSeat?: Seat;
  /** The seat that moved, whose clock a competitive game charges (ADR 0019). */
  mover?: Seat;
  /** The seat whose clock runs after the save, in a competitive game (`runningSeatAfter`). */
  runningSeat?: Seat | null;
  /**
   * How long after the save that clock waits for the move's replay, in a competitive game
   * (`GameEngine.clockDelayMs`, ADR 0024). 0 when left out.
   */
  clockDelayMs?: number;
}

/**
 * Saves moves (or a rematch, with no moves). Undefined when the version no longer matches.
 *
 * A competitive game (ADR 0019) also runs its clock. A move that came after the mover's time ran
 * out isn't saved: the game comes back finished on time (`clock.endReason === 'flag'`). Throws a
 * `RefusedError` for a move during the start countdown or a replay (`not_started`), a setup move
 * after its lobby's deadline (`not_in_lobby`), a rematch (`no_rematch`), or a move that came after
 * the mover's time ran out where a timeout is a rule of the game (`time_up`, ADR 0024): the
 * caller then applies the timeout (`timeoutGame`).
 */
export async function saveGame<State>(
  db: Db,
  game: Game<State>,
  input: SaveInput<State>,
): Promise<Game<State> | undefined> {
  const { data, error } = await db.rpc('save_game', {
    p_game_id: game.id,
    p_expected_version: game.version,
    p_state: asJson(input.state),
    p_state_public: input.statePublic,
    p_status: input.status,
    p_round: input.round,
    p_moves: asJson(input.moves),
    ...(input.result && { p_result: input.result }),
    ...(input.winnerSeat !== undefined && { p_winner_seat: input.winnerSeat }),
    ...(input.mover !== undefined && { p_mover: input.mover }),
    ...(typeof input.runningSeat === 'number' && { p_running_seat: input.runningSeat }),
    ...(input.clockDelayMs && { p_clock_delay_ms: input.clockDelayMs }),
  });
  if (error) refuseOrFail('saveGame', error);
  return data?.id ? toGame<State>(data, game.players) : undefined;
}

// --- Competitive mode (ADR 0019) ----------------------------------------------------

/**
 * Makes a waiting group invitation competitive with `timeControl`, or casual again with null.
 * Undefined when stale, not waiting, not posted in a group, or `userId` isn't its creator.
 */
export async function setTimeControl<State>(
  db: Db,
  game: Game<State>,
  userId: number,
  timeControl: TimeControl | null,
): Promise<Game<State> | undefined> {
  const { data, error } = await db.rpc('set_time_control', {
    p_game_id: game.id,
    p_expected_version: game.version,
    p_user_id: userId,
    ...(timeControl && {
      p_time_control: asJson({
        base_ms: timeControl.baseMs,
        increment_ms: timeControl.incrementMs,
        ...(timeControl.timeoutBonusMs !== undefined && {
          timeout_bonus_ms: timeControl.timeoutBonusMs,
        }),
      }),
    }),
  });
  if (error) fail('setTimeControl', error);
  return data?.id ? toGame<State>(data, game.players) : undefined;
}

/**
 * `seat` taps "Ready" in a ready lobby; a seat already ready gets the game unchanged. Once both
 * are ready the game starts, and `runningSeat`'s clock runs after the 3 s countdown. Throws
 * `RefusedError('not_in_lobby')` outside a ready lobby or after its deadline.
 */
export async function readyGame<State>(
  db: Db,
  game: Game<State>,
  seat: Seat,
  runningSeat: Seat | null,
): Promise<Game<State>> {
  const { data, error } = await db.rpc('ready_game', {
    p_game_id: game.id,
    p_seat: seat,
    ...(runningSeat !== null && { p_running_seat: runningSeat }),
  });
  if (error) refuseOrFail('readyGame', error);
  // `ready_game` returns the game or raises.
  if (!data?.id) fail('readyGame', { message: `no game ${game.id}` });
  return toGame<State>(data, game.players);
}

/**
 * Ends the game on time if its running clock is at zero by the database's clock. Undefined when
 * there's nothing to end: time left, no clock running, or a save of it under way (which flags a
 * late move itself).
 */
export async function flagGame<State>(db: Db, game: Game<State>): Promise<Game<State> | undefined> {
  const { data, error } = await db.rpc('flag_game', { p_game_id: game.id });
  if (error) fail('flagGame', error);
  return data?.id ? toGame<State>(data, game.players) : undefined;
}

/** What the server computed for a timeout, to save (ADR 0024). */
export interface TimeoutInput<State> {
  /** The seat that ran out of time: the one whose clock runs. */
  seat: Seat;
  /** `GameEngine.timeout`'s state. */
  state: State;
  statePublic: boolean;
  status: 'playing' | 'finished';
  result?: 'win' | 'draw';
  winnerSeat?: Seat;
  /** The seat whose clock runs next (`runningSeatAfter`); null once the game is over. */
  runningSeat: Seat | null;
  /** How long that clock waits for the timeout's replay (`GameEngine.clockDelayMs`). */
  clockDelayMs: number;
}

/**
 * Saves a timeout where running out of time is a rule of the game (ADR 0024), if `input.seat`'s
 * clock is really at zero by the database's clock: both clocks gain the bonus. Undefined when
 * there's nothing to do: the time isn't up, or the game changed since `game` was read (another
 * call applied it first).
 */
export async function timeoutGame<State>(
  db: Db,
  game: Game<State>,
  input: TimeoutInput<State>,
): Promise<Game<State> | undefined> {
  const { data, error } = await db.rpc('timeout_competitive_game', {
    p_game_id: game.id,
    p_expected_version: game.version,
    p_seat: input.seat,
    p_state: asJson(input.state),
    p_state_public: input.statePublic,
    p_status: input.status,
    ...(input.result && { p_result: input.result }),
    ...(input.winnerSeat !== undefined && { p_winner_seat: input.winnerSeat }),
    ...(input.runningSeat !== null && { p_running_seat: input.runningSeat }),
    p_clock_delay_ms: input.clockDelayMs,
  });
  if (error) fail('timeoutGame', error);
  return data?.id ? toGame<State>(data, game.players) : undefined;
}

/** What one `clockTick` did. */
export interface TickCounts {
  /** Games ended on time. */
  flagged: number;
  /** Lobbies cancelled past their deadline. */
  cancelled: number;
  /** Games whose clocks moved forward after an outage of the server. */
  shifted: number;
  /**
   * Games out of time where a timeout is a rule of the game (ADR 0024): the database leaves them
   * to the server, which applies each timeout.
   */
  timeoutsDue: string[];
}

/**
 * One tick of the clocks, run every second by the server: compensates an outage, records the
 * tick, ends on time the games out of time and cancels the lobbies past their deadline. Lists
 * the timeouts the server must apply itself (ADR 0024).
 */
export async function clockTick(db: Db): Promise<TickCounts> {
  const { data, error } = await db.rpc('clock_tick');
  if (error) fail('clockTick', error);
  const counts = (data ?? {}) as Partial<Record<keyof TickCounts | 'timeouts_due', unknown>>;
  const count = (value: unknown) => (typeof value === 'number' ? value : 0);
  const due = counts.timeouts_due;
  return {
    flagged: count(counts.flagged),
    cancelled: count(counts.cancelled),
    shifted: count(counts.shifted),
    timeoutsDue: Array.isArray(due) ? due.filter((id) => typeof id === 'string') : [],
  };
}

// --- Message renders (ADR 0010) ---------------------------------------------------

export interface PendingRender {
  gameId: string;
  /** Claims so far, this one included. */
  attempts: number;
}

/** Queues a render of the game's message; coalesces with a pending one. */
export async function enqueueRender(db: Db, gameId: string, delaySeconds = 0): Promise<void> {
  const { error } = await db.rpc('enqueue_render', {
    p_game_id: gameId,
    p_delay_seconds: Math.ceil(delaySeconds),
  });
  if (error) fail('enqueueRender', error);
}

/** Claims due renders; claimed rows are leased so no other worker takes them meanwhile. */
export async function claimRenders(db: Db, limit = 20): Promise<PendingRender[]> {
  const { data, error } = await db.rpc('claim_renders', { p_limit: limit });
  if (error) fail('claimRenders', error);
  return (data ?? []).map((row) => ({ gameId: row.game_id, attempts: row.attempts }));
}

/** The message shows `version`: the pending render is dropped if nothing newer is left. */
export async function markRendered(db: Db, gameId: string, version: number): Promise<void> {
  const { error } = await db.rpc('mark_rendered', { p_game_id: gameId, p_version: version });
  if (error) fail('markRendered', error);
}

/** Gives up on a game's pending render (message gone, bot removed, too many attempts). */
export async function dropRender(db: Db, gameId: string): Promise<void> {
  const { error } = await db.from('message_renders').delete().eq('game_id', gameId);
  if (error) fail('dropRender', error);
}

/** Expires abandoned games and queues their message renders. Returns how many expired. */
export async function expireGames(db: Db): Promise<number> {
  const { data, error } = await db.rpc('expire_games');
  if (error) fail('expireGames', error);
  return data ?? 0;
}
