// Records the clips: `pnpm --filter @xesmona/video-capture record [clip…]`, all of them by default.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { Backend, GAME_ID } from './backend';
import type { Scenario, SiteScenario } from './scenario';
import { capFootballClip } from './scenarios/cap-football';
import { clocksClip } from './scenarios/clocks';
import { dotsAndBoxesClip } from './scenarios/dots-and-boxes';
import { fleetClip } from './scenarios/fleet';
import { fourInARowClip } from './scenarios/four-in-a-row';
import { readyLobbyClip } from './scenarios/ready-lobby';
import { wallRaceClip } from './scenarios/wall-race';
import { standingsClip, bracketClip } from './scenarios/site';
import { wallsClip } from './scenarios/walls';
import { FPS, GameStage, Stage } from './stage';

const SCENARIOS: Scenario[] = [
  fourInARowClip,
  capFootballClip,
  wallsClip,
  wallRaceClip,
  dotsAndBoxesClip,
  fleetClip,
  clocksClip,
  readyLobbyClip,
];

const SITE_SCENARIOS: SiteScenario[] = [standingsClip, bracketClip];

/** Screens in CSS pixels; times their scale, both give the video's 1080×1920. */
const PHONE = { width: 360, height: 640, scale: 3 };
/** Larger, so the table's 16 rows fit. */
const SITE_SCREEN = { width: 432, height: 768, scale: 2.5 };
const SIZE = '1080×1920';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const OUT = here('../out/');

interface DevServer {
  url: string;
  stop: () => void;
}

/** A Vite dev server on a port of its own. */
async function startVite(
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
const startMiniApp = () =>
  startVite(here('../../miniapp-games'), 5190, {
    base: '/apps/games/',
    env: { SERVER_URL: 'http://127.0.0.1:9' },
  });

/** The page with the tournament site's table and bracket. */
const startSite = () =>
  startVite(here('..'), 5191, { args: ['--config', 'site/vite.config.ts', 'site'] });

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

/**
 * Records one clip: `open` loads the page in real time; then its clock stops and `play` moves it
 * frame by frame.
 */
async function record(
  browser: Browser,
  id: string,
  { width, height, scale }: typeof PHONE,
  open: (page: Page) => Promise<void>,
  play: (page: Page, onFrame: () => Promise<void>) => Promise<void>,
) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: 'dark',
  });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript({ path: here('./virtual-time.js') });
    await open(page);
    // Entrance animations end and late requests arrive.
    await page.waitForTimeout(800);
    await page.evaluate('window.__video.freeze()');

    const file = `${OUT}${id}.mp4`;
    const encoder = startEncoder(file);
    const cdp = await context.newCDPSession(page);
    let frames = 0;
    const onFrame = async () => {
      const top = await page.evaluate(() => window.scrollY);
      const { data } = await cdp.send('Page.captureScreenshot', {
        optimizeForSpeed: true,
        // Without a clip the capture comes at one pixel per CSS pixel. It is in page coordinates.
        clip: { x: 0, y: top, width, height, scale },
      });
      const png = Buffer.from(data, 'base64');
      // A PNG's width and height are at bytes 16 and 20.
      const size = `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`;
      if (size !== SIZE) throw new Error(`${id}: a frame is ${size}, not ${SIZE}`);
      await encoder.write(png);
      frames++;
    };
    try {
      await play(page, onFrame);
    } finally {
      await encoder.end();
    }
    if (errors.length > 0) throw new Error(`${id}: ${errors.join('; ')}`);
    console.log(`${file} · ${(frames / FPS).toFixed(1)} s`);
  } finally {
    await context.close();
  }
}

function recordMatch(browser: Browser, url: string, { id, match, play, reached }: Scenario) {
  const backend = new Backend(match);
  const open = async (page: Page) => {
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
  };
  return record(browser, id, PHONE, open, async (page, onFrame) => {
    await play(new GameStage(page, backend, onFrame));
    if (!reached(backend.state, backend.flagged, backend.started))
      throw new Error(`${id}: the match did not go as planned`);
  });
}

function recordSite(browser: Browser, url: string, { id, start, play }: SiteScenario) {
  const open = async (page: Page) => {
    await page.goto(`${url}#${start}`);
    await page.locator('main section').waitFor();
  };
  return record(browser, id, SITE_SCREEN, open, (page, onFrame) => play(new Stage(page, onFrame)));
}

const wanted = process.argv.slice(2);
const known = [...SCENARIOS, ...SITE_SCENARIOS].map(({ id }) => id);
const unknown = wanted.filter((id) => !known.includes(id));
if (unknown.length > 0) {
  console.error(`Unknown clips: ${unknown.join(', ')}. Known: ${known.join(', ')}`);
  process.exit(1);
}
const chosen = ({ id }: { id: string }) => wanted.length === 0 || wanted.includes(id);
const matches = SCENARIOS.filter(chosen);
const siteClips = SITE_SCENARIOS.filter(chosen);

await mkdir(OUT, { recursive: true });
const servers: DevServer[] = [];
const serve = async (start: () => Promise<DevServer>) => {
  const server = await start();
  servers.push(server);
  return server.url;
};
try {
  const browser = await chromium.launch();
  try {
    // Both servers first: a clip that failed while the second starts would go unhandled.
    const miniApp = matches.length > 0 ? await serve(startMiniApp) : '';
    const site = siteClips.length > 0 ? await serve(startSite) : '';
    const clips = [
      ...matches.map((scenario) => recordMatch(browser, miniApp, scenario)),
      ...siteClips.map((scenario) => recordSite(browser, site, scenario)),
    ];
    for (const result of await Promise.allSettled(clips)) {
      if (result.status === 'fulfilled') continue;
      console.error(result.reason);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
} finally {
  for (const server of servers) server.stop();
}
