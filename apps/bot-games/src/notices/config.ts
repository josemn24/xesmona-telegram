// Turn notice timings (ADR 0018). The 60 s delay also lives in the trigger
// (supabase/schemas/60_turn_notices.sql): change both together.

/** How long after a change the awaited player may answer before being notified. */
export const NOTICE_DELAY_S = 60;
/** A player seen this recently (heartbeat or move) is watching the game: no notice. */
export const PRESENCE_FRESH_S = 40;
/** The least time between two notices to the same player in the same game. */
export const NOTICE_COOLDOWN_S = 5 * 60;
/** Failed sends of one change before giving up on it. */
export const MAX_NOTICE_ATTEMPTS = 3;
