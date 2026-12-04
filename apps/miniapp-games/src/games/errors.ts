// What the player reads when a request fails: never the raw error code.
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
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
