// The admin metrics route (ADR 0020) with the database stubbed: who gets an answer, and which.
import type { BotEnv, Db } from '@xesmona/contracts';
import { signInitData } from '@xesmona/telegram-auth/testing';
import type { Bot } from 'grammy';
import { describe, expect, it, vi } from 'vitest';
import { gamesApi } from '.';

const TOKEN = '123456:TEST-token_for-unit-tests';
const ADMIN = { id: 9_000_000_301, first_name: 'Admin' };
const PLAYER = { id: 9_000_000_302, first_name: 'Player' };
const METRICS = { period: { days: 30 } };

function setup(config: Partial<BotEnv> = { ADMIN_IDS: new Set([ADMIN.id]) }, rpcError = false) {
  const rpc = vi.fn(() =>
    Promise.resolve(
      rpcError ? { data: null, error: { message: 'boom' } } : { data: METRICS, error: null },
    ),
  );
  const app = gamesApi({} as Bot, { TOKEN, ...config }, { db: { rpc } as unknown as Db });
  const get = (path: string, user?: typeof ADMIN) =>
    app.request(path, {
      headers: user ? { authorization: `tma ${signInitData({ user }, TOKEN)}` } : {},
    });
  return { rpc, get };
}

describe('GET /admin/metrics', () => {
  it('needs initData', async () => {
    const { rpc, get } = setup();
    const res = await get('/admin/metrics?days=7');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: 'missing_init_data' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses anyone who is not an admin, whatever the period', async () => {
    const { rpc, get } = setup();
    for (const path of ['/admin/metrics?days=7', '/admin/metrics?days=8', '/admin/metrics']) {
      const res = await get(path, PLAYER);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ code: 'not_admin' });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses everyone when no admin is configured', async () => {
    const { rpc, get } = setup({});
    const res = await get('/admin/metrics?days=7', ADMIN);
    expect(res.status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('answers an admin with the metrics, never cached', async () => {
    const { rpc, get } = setup();
    const res = await get('/admin/metrics?days=30', ADMIN);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual(METRICS);
    expect(rpc).toHaveBeenCalledWith('admin_metrics', { p_days: 30 });
  });

  it.each(['', '?days=8', '?days=07', '?days=7.0', '?days=abc', '?days=-7'])(
    'rejects the period %j',
    async (query) => {
      const { rpc, get } = setup();
      const res = await get(`/admin/metrics${query}`, ADMIN);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ code: 'invalid_payload' });
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it('fails with 500 when the database does', async () => {
    const { get } = setup(undefined, true);
    const res = await get('/admin/metrics?days=7', ADMIN);
    expect(res.status).toBe(500);
  });
});
