// Records the clips: `pnpm --filter @xesmona/video-capture record [clip…]`, all of them by default.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright';
import { Backend, GAME_ID } from './backend';
import type { Scenario } from './scenario';
import { capFootballClip } from './scenarios/cap-football';
import { dotsAndBoxesClip } from './scenarios/dots-and-boxes';
import { fleetClip } from './scenarios/fleet';
import { fourInARowClip } from './scenarios/four-in-a-row';
import { wallRaceClip } from './scenarios/wall-race';
import { wallsClip } from './scenarios/walls';
import { FPS, Stage } from './stage';

const SCENARIOS: Scenario[] = [
  fourInARowClip,
  capFootballClip,
  wallsClip,
  wallRaceClip,
  dotsAndBoxesClip,
  fleetClip,
];

/** A phone screen in CSS pixels; three times that is the video's 1080×1920. */
const VIEWPORT = { width: 360, height: 640 };
const SCALE = 3;
const SIZE = `${VIEWPORT.width * SCALE}×${VIEWPORT.height * SCALE}`;
const PORT = 5190;

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const OUT = here('../out/');

/** The Mini App's own dev server, on a port of its own and with no backend behind it. */
async function startMiniApp() {
  const cwd = here('../../miniapp-games');
  const vite = spawn(`${cwd}/node_modules/.bin/vite`, ['--strictPort'], {
    cwd,
    env: { ...process.env, PORT: String(PORT), SERVER_URL: 'http://127.0.0.1:9' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const url = `http://localhost:${PORT}/apps/games/`;
  for (let i = 0; i < 100; i++) {
    if (vite.exitCode !== null) throw new Error(`Vite stopped; is port ${PORT} in use?`);
    const up = await fetch(url).then(
      (response) => response.ok,
      () => false,
    );
    if (up) return { url, stop: () => vite.kill() };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  vite.kill();
  throw new Error('The Mini App did not start');
}

function startEncoder(file: string) {
  const encoder = spawn(
    'ffmpeg',
    [
      ...['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS)],
      ...['-c:v', 'png', '-i', '-'],
      ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'],
      ...['-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-movflags', '+faststart'],
      ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', file],
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const closed = once(encoder, 'close');
  return {
    async write(frame: Buffer) {
      if (!encoder.stdin.write(frame)) await once(encoder.stdin, 'drain');
    },
    async end() {
      encoder.stdin.end();
      const [code] = await closed;
      if (code !== 0) throw new Error(`ffmpeg failed (${code})`);
    },
  };
}

async function record(browser: Browser, url: string, { id, match, play, reached }: Scenario) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    colorScheme: 'dark',
  });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const backend = new Backend(match);
    await page.addInitScript({ path: here('./virtual-time.js') });
    await backend.install(page);

    // The Mini App's development mock of Telegram reads who opened which game from here.
    const initData = new URLSearchParams({
      auth_date: String(Math.floor(Date.now() / 1000)),
      user: JSON.stringify({ id: 1, first_name: match.players[match.you], language_code: 'en' }),
      start_param: GAME_ID.replaceAll('-', ''),
      signature: 'video',
      hash: 'video',
    });
    await page.goto(`${url}?${new URLSearchParams({ devInitData: String(initData) })}`);
    await page.locator('main header').waitFor();
    await Promise.race([
      backend.live,
      page.waitForTimeout(15_000).then(() => Promise.reject(new Error('No live updates'))),
    ]);
    // Entrance animations end and the refresh after joining arrives.
    await page.waitForTimeout(800);
    await page.evaluate('window.__video.freeze()');

    const file = `${OUT}${id}.mp4`;
    const encoder = startEncoder(file);
    const cdp = await context.newCDPSession(page);
    let frames = 0;
    const stage = new Stage(page, backend, async () => {
      const { data } = await cdp.send('Page.captureScreenshot', {
        optimizeForSpeed: true,
        // Without a clip the capture comes at one pixel per CSS pixel.
        clip: { x: 0, y: 0, ...VIEWPORT, scale: SCALE },
      });
      const png = Buffer.from(data, 'base64');
      // A PNG's width and height are at bytes 16 and 20.
      const size = `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`;
      if (size !== SIZE) throw new Error(`${id}: a frame is ${size}, not ${SIZE}`);
      await encoder.write(png);
      frames++;
    });
    try {
      await play(stage);
    } finally {
      await encoder.end();
    }
    if (errors.length > 0) throw new Error(`${id}: ${errors.join('; ')}`);
    if (!reached(backend.state)) throw new Error(`${id}: the match did not go as planned`);
    console.log(`${file} · ${(frames / FPS).toFixed(1)} s`);
  } finally {
    await context.close();
  }
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !SCENARIOS.some((scenario) => scenario.id === id));
if (unknown.length > 0) {
  console.error(
    `Unknown clips: ${unknown.join(', ')}. Known: ${SCENARIOS.map((s) => s.id).join(', ')}`,
  );
  process.exit(1);
}
const chosen = SCENARIOS.filter(({ id }) => wanted.length === 0 || wanted.includes(id));

await mkdir(OUT, { recursive: true });
const miniApp = await startMiniApp();
try {
  const browser = await chromium.launch();
  try {
    const results = await Promise.allSettled(chosen.map((s) => record(browser, miniApp.url, s)));
    for (const result of results) {
      if (result.status === 'fulfilled') continue;
      console.error(result.reason);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
} finally {
  miniApp.stop();
}
