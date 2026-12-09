// Calls to the games bot's API (mounted by the server at /api/games). Every request carries the
// raw initData; the server validates it (ADR 0007), never initDataUnsafe.
import { initData } from '@tma.js/sdk-react';
import { ApiError } from './games/errors';

/** Longest an API request may take before the Mini App gives up on it. */
const API_TIMEOUT_MS = 10_000;

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; keepalive?: boolean } = {},
) {
  let res: Response;
  try {
    res = await fetch(`/api/games${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `tma ${initData.raw() ?? ''}`,
        ...(init.body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(init.body !== undefined && { body: JSON.stringify(init.body) }),
      // Lets a request sent while the page is being hidden outlive it (presence, ADR 0018).
      ...(init.keepalive && { keepalive: true }),
      // A hung request would keep `sending` on and block the board; this reports it as offline.
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const body = (await res.json().catch(() => ({}))) as { code?: string };
  if (!res.ok) throw new ApiError(res.status, body.code ?? 'error');
  return body as T;
}
