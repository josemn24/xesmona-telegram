// Turn notice persistence (ADR 0018): the rows the trigger on `games` writes and the worker
// claims, and the players' presence. SQL in supabase/schemas/60_turn_notices.sql.
import type { Database, Db } from '@xesmona/contracts';
import type { Seat } from '@xesmona/games';

type NoticeRow = Database['public']['Tables']['game_notices']['Row'];

export interface NoticeState {
  gameId: string;
  /** The game's version at the change this notice is about. */
  version: number;
  changedAt: Date;
  /** The change started the game (the second player joined). */
  isStart: boolean;
  /** The game is in a competitive lobby (ADR 0019): the notice asks the creator to get ready. */
  isLobby: boolean;
  /** Failed sends for this change. */
  attempts: number;
  /** The notice shown in the chat, if any. */
  live: { messageId: number; seats: Seat[] } | null;
  /** Last notice per seat. */
  notifiedAt: [Date | null, Date | null];
}

function fail(action: string, error: { message: string }): never {
  throw new Error(`[notices] ${action} failed: ${error.message}`);
}

const toDate = (value: string | null) => (value === null ? null : new Date(value));

function toNotice(row: NoticeRow): NoticeState {
  return {
    gameId: row.game_id,
    version: row.version,
    changedAt: new Date(row.changed_at),
    isStart: row.is_start,
    isLobby: row.is_lobby,
    attempts: row.attempts,
    live:
      row.live_message_id === null
        ? null
        : { messageId: row.live_message_id, seats: (row.live_seats ?? []) as Seat[] },
    notifiedAt: [toDate(row.notified_at_0), toDate(row.notified_at_1)],
  };
}

/** Claims due notices; claimed rows are leased so no other worker takes them meanwhile. */
export async function claimNotices(db: Db, limit = 20): Promise<NoticeState[]> {
  const { data, error } = await db.rpc('claim_notices', { p_limit: limit });
  if (error) fail('claimNotices', error);
  return (data ?? []).map(toNotice);
}

/** A notice about `version` was sent to `seats` as message `messageId`. */
export async function noticeSent(
  db: Db,
  gameId: string,
  version: number,
  seats: readonly Seat[],
  messageId: number,
): Promise<void> {
  const { error } = await db.rpc('notice_sent', {
    p_game_id: gameId,
    p_version: version,
    p_seats: [...seats],
    p_message_id: messageId,
  });
  if (error) fail('noticeSent', error);
}

/** The live notice `messageId` is gone from the chat. */
export async function noticeDeleted(db: Db, gameId: string, messageId: number): Promise<void> {
  const { error } = await db.rpc('notice_deleted', {
    p_game_id: gameId,
    p_message_id: messageId,
  });
  if (error) fail('noticeDeleted', error);
}

/**
 * Looks at the change `version` again in `seconds`, or never (`null`) until the next change.
 * `failed` counts a failed send. A newer change keeps its own schedule.
 */
export async function rescheduleNotice(
  db: Db,
  gameId: string,
  version: number,
  seconds: number | null,
  failed = false,
): Promise<void> {
  const { error } = await db.rpc('reschedule_notice', {
    p_game_id: gameId,
    p_version: version,
    // The generated types don't know the parameter is nullable.
    p_seconds: (seconds === null ? null : Math.ceil(seconds)) as number,
    p_failed: failed,
  });
  if (error) fail('rescheduleNotice', error);
}

/** Forgets the game's notices once nothing is left to do for the change `version`. */
export async function dropNotice(db: Db, gameId: string, version: number): Promise<void> {
  const { error } = await db.rpc('drop_notice', { p_game_id: gameId, p_version: version });
  if (error) fail('dropNotice', error);
}

/** The player has the game open (heartbeat or an accepted move). */
export async function touchPresence(db: Db, gameId: string, userId: number): Promise<void> {
  const { error } = await db.rpc('touch_presence', {
    p_game_id: gameId,
    p_telegram_user_id: userId,
  });
  if (error) fail('touchPresence', error);
}

/** The player closed the game. */
export async function clearPresence(db: Db, gameId: string, userId: number): Promise<void> {
  const { error } = await db.rpc('clear_presence', {
    p_game_id: gameId,
    p_telegram_user_id: userId,
  });
  if (error) fail('clearPresence', error);
}

/** When each player of the game was last seen in it, by Telegram user id. */
export async function loadPresence(db: Db, gameId: string): Promise<Map<number, Date>> {
  const { data, error } = await db
    .from('game_presence')
    .select('telegram_user_id, seen_at')
    .eq('game_id', gameId);
  if (error) fail('loadPresence', error);
  return new Map((data ?? []).map((row) => [row.telegram_user_id, new Date(row.seen_at)]));
}

export interface MentionUser {
  id: number;
  firstName: string;
  username: string | null;
}

/** The players' current names, for mentions. */
export async function loadMentionUsers(db: Db, ids: readonly number[]): Promise<MentionUser[]> {
  const { data, error } = await db
    .from('telegram_users')
    .select('id, first_name, username')
    .in('id', [...ids]);
  if (error) fail('loadMentionUsers', error);
  return (data ?? []).map((row) => ({
    id: row.id,
    firstName: row.first_name,
    username: row.username,
  }));
}
