// What the player reads when a request fails: never the raw error code.
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    /** The answer's body, for errors that carry more than a code (`FlaggedResponse`). */
    public readonly body?: unknown,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

export const ERRORS: Record<string, string> = {
  stale: 'The board changed. Try again.',
  not_your_turn: "It's not your turn.",
  invalid_move: "You can't play there.",
  not_playing: 'The game is over.',
  offline: "Can't reach the server. Check your connection.",
  not_found: 'This game no longer exists.',
  // Competitive mode (ADR 0019).
  not_started: "The game hasn't started yet.",
  not_in_lobby: 'The lobby is over.',
  flagged: "Time's up.",
  // Cap Football (ADR 0024): the time ran out, and the other player got a goal.
  timed_out: "Time's up: a goal for your opponent.",
};

export const SESSION_EXPIRED = 'This game session expired. Close and reopen the game.';

export const GENERIC_ERROR = 'Something went wrong. Try again.';

/** A message for the player, or `fallback` for an error without one. */
export function messageFor(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  // Every 401 comes from the initData check: expired (24 h max age), missing or invalid.
  // Only reopening the Mini App gets Telegram to sign a fresh one.
  if (error.status === 401) return SESSION_EXPIRED;
  return ERRORS[error.code] ?? fallback;
}
