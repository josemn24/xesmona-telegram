import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Hono } from 'hono';
import { afterAll, describe, expect, it } from 'vitest';
import { cacheControl, serveApp } from './static';

describe('static Mini Apps', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'xesmona-static-'));
  mkdirSync(path.join(dir, 'assets'));
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>Games</title>');
  writeFileSync(path.join(dir, 'assets', 'index-AbC123.js'), 'console.log(1)');
  writeFileSync(path.join(dir, 'icon.svg'), '<svg/>');
  const app = new Hono();
  serveApp(app, 'games', dir);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const get = async (url: string) => {
    const res = await app.request(url);
    return {
      status: res.status,
      type: res.headers.get('Content-Type'),
      cache: res.headers.get('Cache-Control'),
    };
  };

  it('revalidates index.html on every open, as the entry and as the SPA fallback', async () => {
    for (const url of ['/apps/games/', '/apps/games/index.html', '/apps/games/some/route']) {
      expect(await get(url)).toMatchObject({ status: 200, cache: 'no-cache' });
    }
  });

  it('caches hashed build assets for good', async () => {
    expect(await get('/apps/games/assets/index-AbC123.js')).toMatchObject({
      status: 200,
      cache: 'public, max-age=31536000, immutable',
    });
  });

  it('never makes the fallback page immutable for a missing asset', async () => {
    const missing = await get('/apps/games/assets/index-Old999.js');
    expect(missing.type).toMatch(/^text\/html/);
    expect(missing.cache).toBe('no-cache');
  });

  it('revalidates files outside assets/, which keep their names across builds', async () => {
    expect(await get('/apps/games/icon.svg')).toMatchObject({ status: 200, cache: 'no-cache' });
  });

  it('decides by path and content type', () => {
    expect(cacheControl('/apps/games/assets/a-1.css', 'text/css')).toContain('immutable');
    expect(cacheControl('/apps/games/assets/a-1.html', 'text/html; charset=utf-8')).toBe(
      'no-cache',
    );
    expect(cacheControl('/apps/games/assets/', 'text/html')).toBe('no-cache');
  });
});
