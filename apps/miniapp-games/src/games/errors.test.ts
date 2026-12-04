import { describe, expect, it } from 'vitest';
import { ApiError, GENERIC_ERROR, SESSION_EXPIRED, messageFor } from './errors';

describe('messageFor', () => {
  it('asks to reopen the game on any 401', () => {
    expect(messageFor(new ApiError(401, 'invalid_hash'), GENERIC_ERROR)).toBe(SESSION_EXPIRED);
    expect(messageFor(new ApiError(401, 'stale'), GENERIC_ERROR)).toBe(SESSION_EXPIRED);
  });

  it('explains the known error codes', () => {
    expect(messageFor(new ApiError(409, 'stale'), GENERIC_ERROR)).toBe(
      'The board changed. Try again.',
    );
    expect(messageFor(new ApiError(404, 'not_found'), GENERIC_ERROR)).toBe(
      'This game no longer exists.',
    );
    expect(messageFor(new ApiError(0, 'offline'), GENERIC_ERROR)).toBe(
      "Can't reach the server. Check your connection.",
    );
  });

  it('falls back for unknown codes and other errors', () => {
    expect(messageFor(new ApiError(500, 'error'), GENERIC_ERROR)).toBe(GENERIC_ERROR);
    expect(messageFor(new TypeError('Failed to fetch'), 'fallback')).toBe('fallback');
    expect(messageFor(undefined, 'fallback')).toBe('fallback');
  });
});
