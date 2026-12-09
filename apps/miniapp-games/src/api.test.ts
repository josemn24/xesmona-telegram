import { SERVER_TIME_HEADER } from '@xesmona/games/api';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tma.js/sdk-react', () => ({ initData: { raw: () => 'signed' } }));

const { api, resetServerSkew, serverSkewMs } = await import('./api');

/** A fetch answered `delayMs` later with the server's clock at `serverNow`. */
function answer(serverNow: number, delayMs: number, status = 200) {
  vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() => {
    vi.advanceTimersByTime(delayMs);
    return Promise.resolve(
      new Response(JSON.stringify(status === 200 ? { ok: true } : { code: 'stale' }), {
        status,
        headers: { [SERVER_TIME_HEADER]: String(serverNow) },
      }),
    );
  });
}

describe('server skew (ADR 0019)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetServerSkew();
  });

  it('keeps the answer with the shortest round trip, errors included', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    expect(serverSkewMs()).toBe(0);

    // Sent at 1 000 000, answered at 1 000 400: the server said 1 060 200 at the midpoint.
    answer(1_060_200, 400);
    await api('/a');
    expect(serverSkewMs()).toBe(60_000);

    // A slower answer says nothing new.
    answer(1_000_000, 2_000);
    await api('/b');
    expect(serverSkewMs()).toBe(60_000);

    // A faster one wins, even a refusal.
    const sent = Date.now();
    answer(sent + 50 + 59_000, 100, 409);
    await expect(api('/c')).rejects.toMatchObject({ code: 'stale' });
    expect(serverSkewMs()).toBe(59_000);
  });

  it('ignores answers without the header', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}'));
    await api('/d');
    expect(serverSkewMs()).toBe(0);
  });
});
