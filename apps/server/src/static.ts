import path from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';

/** Vite's content-hashed build files: a new build gets new names, so they never go stale. */
const IMMUTABLE = 'public, max-age=31536000, immutable';
/** Everything else, `index.html` above all: revalidated on every open, so a deploy is seen at once. */
const REVALIDATE = 'no-cache';

/**
 * The `Cache-Control` of a static file. Without one, a phone's webview may cache `index.html`
 * by its `Last-Modified` and keep loading an old bundle after a deploy, one that can't play a
 * changed game (ADR 0023, part 4). HTML is never immutable, even under `assets/`: a missing
 * asset falls back to `index.html`.
 */
export function cacheControl(requestPath: string, contentType: string | null) {
  if (contentType?.startsWith('text/html')) return REVALIDATE;
  return /\/assets\/[^/]+$/.test(requestPath) ? IMMUTABLE : REVALIDATE;
}

/** Serves a built SPA at `/apps/<name>/`, with `index.html` for any unknown path. */
export function serveApp(app: Hono, name: string, dir: string) {
  const root = path.relative(process.cwd(), dir);
  const prefix = `/apps/${name}`;
  app.use(`${prefix}/*`, async (c, next) => {
    await next();
    if (c.res.ok) {
      c.res.headers.set(
        'Cache-Control',
        cacheControl(c.req.path, c.res.headers.get('Content-Type')),
      );
    }
  });
  app.use(
    `${prefix}/*`,
    serveStatic({ root, rewriteRequestPath: (p) => p.slice(prefix.length) || '/' }),
  );
  app.get(`${prefix}/*`, serveStatic({ root, path: 'index.html' })); // fallback SPA
}
