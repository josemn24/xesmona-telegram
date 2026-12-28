// The local Vite servers behind the clips and the drag test.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export interface DevServer {
  url: string;
  stop: () => void;
}

/** A Vite dev server on a port of its own. */
export async function startVite(
  cwd: string,
  port: number,
  { args = [], base = '/', env = {} }: { args?: string[]; base?: string; env?: object } = {},
): Promise<DevServer> {
  const vite = spawn(`${cwd}/node_modules/.bin/vite`, [...args, '--strictPort'], {
    cwd,
    env: { ...process.env, PORT: String(port), ...env },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const url = `http://localhost:${port}${base}`;
  for (let i = 0; i < 100; i++) {
    if (vite.exitCode !== null) throw new Error(`Vite stopped; is port ${port} in use?`);
    const up = await fetch(url).then(
      (response) => response.ok,
      () => false,
    );
    if (up) return { url, stop: () => vite.kill() };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  vite.kill();
  throw new Error(`Nothing answers at ${url}`);
}

/** The Mini App, with no backend behind it. */
export const startMiniApp = () =>
  startVite(here('../../miniapp-games'), 5190, {
    base: '/apps/games/',
    env: { SERVER_URL: 'http://127.0.0.1:9' },
  });
