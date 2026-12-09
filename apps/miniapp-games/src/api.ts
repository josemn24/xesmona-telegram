// Calls to the games bot's API (mounted by the server at /api/games). Every request carries the
// raw initData; the server validates it (ADR 0007), never initDataUnsafe. Every answer also
// carries the server's clock, from which the competitive mode's clocks measure how far this
// device's clock is off (ADR 0019).
import { initData } from '@tma.js/sdk-react';
import { SERVER_TIME_HEADER } from '@xesmona/games/api';
import { bestSkew, skewSample, type SkewSample } from '@xesmona/games/clock';
import { ApiError } from './games/errors';

/** Longest an API request may take before the Mini App gives up on it. */
const API_TIMEOUT_MS = 10_000;

/**
 * The least uncertain skew sample so far (shortest round trip, `bestSkew`). Only HTTP answers
 * feed it: a broadcast's delay varies too much to say when the server sent it.
 */
let best: SkewSample | undefined;

/** Server time minus this device's time, in ms; 0 until an answer has said otherwise. */
export const serverSkewMs = () => bestSkew(best ? [best] : []);

/** Records the `Server-Time` of an answer to a request sent at `sentAt` (`Date.now()`). */
export function recordServerTime(header: string | null, sentAt: number, receivedAt: number) {
  const serverNow = Number(header);
  if (!header || !Number.isFinite(serverNow)) return;
  const sample = skewSample(serverNow, sentAt, receivedAt);
  if (!best || sample.roundTripMs < best.roundTripMs) best = sample;
}

/** Forgets the samples (tests). */
export const resetServerSkew = () => {
  best = undefined;
};

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; keepalive?: boolean } = {},
) {
  let res: Response;
  const sentAt = Date.now();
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
  recordServerTime(res.headers.get(SERVER_TIME_HEADER), sentAt, Date.now());
  const body = (await res.json().catch(() => ({}))) as { code?: string };
  if (!res.ok) throw new ApiError(res.status, body.code ?? 'error', body);
  return body as T;
}
