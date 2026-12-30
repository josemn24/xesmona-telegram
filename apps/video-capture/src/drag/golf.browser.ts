// Shooting in Cap Golf, in the real Mini App. The pull itself is Cap Football's, tested in
// drag.browser.ts: this checks what Cap Golf adds, from the balls and the water to how it ends.
import {
  SHOT_LIMIT,
  capGolf,
  initialState,
  type Pieces,
  type Point,
  type State,
} from '@xesmona/games/cap-golf';
import { chromium, webkit, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi, type TestContext } from 'vitest';
import { Backend, type AnyEngine, type Match } from '../backend';
import { openMatch } from '../open';
import { startMiniApp, type DevServer } from '../servers';

const inWebKit = process.env.DRAG_BROWSER === 'webkit';
// The board as the player knows it, written here on purpose: the test must not follow the code.
const DRAWN = 632;
const MARGIN = 16;
const CAPS = [
  { x: 240, y: 890 },
  { x: 360, y: 890 },
];
const FULL_PULL = 64;
/** Pulls about half the strength: from `LINED_UP`, it holes the ball. */
const HALF_PULL = 44;
const FAR = { x: 500, y: 900 };
const LINED_UP = { x: 300, y: 330 };
/** Seat 0's cap and ball in line with the hole. */
const lined: Pieces = [LINED_UP, FAR, { x: 300, y: 270 }, { x: 500, y: 700 }];
/** A bot that only gives its cap a nudge. */
const nudger: AnyEngine = { ...capGolf, chooseMove: () => ({ dx: 32, dy: 0 }) };

let server: DevServer;
let browser: Browser;
beforeAll(async () => {
  server = await startMiniApp();
  browser = await (inWebKit ? webkit : chromium).launch();
  // Vite prepares the dependencies on the first load, and may reload the page when it ends.
  const ends: (() => unknown)[] = [];
  const { page } = await start({ onTestFinished: (end) => void ends.push(end as () => unknown) });
  await page.waitForLoadState('networkidle');
  for (const end of ends) await end();
});
afterAll(async () => {
  await browser?.close();
  server?.stop();
});

async function start(
  { onTestFinished }: Pick<TestContext, 'onTestFinished'>,
  state: Partial<State> = {},
  you: Match['you'] = 0,
  bot?: Match['bot'],
  engine: AnyEngine = capGolf,
) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  const errors: string[] = [];
  onTestFinished(async () => {
    await page.route('**/*', (route) => route.abort());
    await page.waitForTimeout(150);
    await context.close();
    expect(errors).toEqual([]);
  });
  page.on('pageerror', (error) => errors.push(error.message));
  const sent: { dx: number; dy: number }[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/moves')) sent.push(request.postDataJSON().move);
  });
  const match: Match = {
    engine,
    state: { ...initialState(0), ...state },
    players: ['Alex', 'Sam'],
    you,
    ...(bot && { bot }),
  };
  const backend = new Backend(match);
  await openMatch(page, server.url, backend, match);
  await page.locator('.golf-board').waitFor();
  await page.waitForTimeout(800);

  const saved = () => backend.state as State;
  const onScreen = async ({ x, y }: Point) => {
    const box = (await page.locator('.golf-board').boundingBox())!;
    const scale = box.width / DRAWN;
    return { x: box.x + (x + MARGIN) * scale, y: box.y + (y + MARGIN) * scale };
  };
  const pull = async (from: Point, by: Point) => {
    const pressed = await onScreen(from);
    await page.mouse.move(pressed.x, pressed.y);
    await page.mouse.down();
    await page.waitForTimeout(250); // An edge zoom moves the cap.
    const centre = await onScreen(from);
    await page.mouse.move(centre.x + by.x, centre.y + by.y, { steps: 8 });
  };
  const shoot = async (from: Point, by: Point) => {
    const before = sent.length;
    await pull(from, by);
    await page.mouse.up();
    await vi.waitFor(() => expect(sent).toHaveLength(before + 1));
  };
  /** The pieces drawn: both caps, and then both balls. */
  const drawn = () =>
    page.locator('.golf-board [data-piece]').evaluateAll((all) =>
      Object.fromEntries(
        all.map((piece) => {
          const [x, y] = piece.getAttribute('transform')!.match(/-?[\d.]+/g)!;
          return [piece.getAttribute('data-piece')!, { x: Number(x), y: Number(y) }];
        }),
      ),
    );
  /** How a seat's ball lies: its stripe. */
  const stripe = (seat: number) =>
    page.locator(`[data-piece="${seat + 2}"] [data-stripe]`).getAttribute('d');
  /** My turn, with nothing left to play. */
  const ready = () => page.locator('.golf-ready').waitFor({ timeout: 20_000 });
  const score = (seat: number) => page.locator(`[data-score="${seat}"]`).innerText();
  return { page, backend, sent, saved, onScreen, pull, shoot, drawn, stripe, ready, score };
}

describe.concurrent('shooting in Cap Golf', () => {
  for (const you of [0, 1] as const) {
    it(`sends seat ${you}'s shot, the same way round for both`, async (test) => {
      const game = await start(test, { ...initialState(you) }, you);
      expect(await game.drawn()).toMatchObject({ 0: CAPS[0], 1: CAPS[1] });
      await game.shoot(CAPS[you]!, { x: 0, y: FULL_PULL + 1 });
      const [move] = game.sent;
      expect(Object.keys(move!).sort()).toEqual(['dx', 'dy']);
      expect(move!.dy).toBeLessThan(-990);
      expect(Math.abs(move!.dx)).toBeLessThan(18);
      await game.page
        .getByText('Waiting for Sam…')
        .or(game.page.getByText('Waiting for Alex…'))
        .waitFor();
      expect(await game.score(you)).toBe(`Shots 1 of ${SHOT_LIMIT}`);
      expect(await game.score(you === 0 ? 1 : 0)).toBe(`Shots 0 of ${SHOT_LIMIT}`);
      expect(await game.drawn()).toEqual({ ...game.saved().pieces });
    });
  }

  it('shows the cap’s way up to the ball, and not the ball’s', async (test) => {
    const game = await start(test, { pieces: lined });
    await game.pull(LINED_UP, { x: 0, y: FULL_PULL });
    const ring = game.page.locator('.golf-board circle[stroke-dasharray="5 6"]');
    const box = (await ring.boundingBox())!;
    // The ball is at 270, its radius is 18 and the cap's 32.
    const contact = await game.onScreen({ x: 300, y: 320 });
    expect(Math.abs(box.x + box.width / 2 - contact.x)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - contact.y)).toBeLessThan(2);
    // Only the dotted line of the cap.
    expect(await game.page.locator('.golf-board line').count()).toBe(1);
    await game.page.mouse.up();
    await vi.waitFor(() => expect(game.sent).toHaveLength(1));
  });

  it('shows the hole of the match, and the cap’s way up to a wall', async (test) => {
    const from = { x: 240, y: 770 };
    const pieces: Pieces = [from, FAR, { x: 100, y: 900 }, { x: 500, y: 700 }];
    const game = await start(test, { hole: 4, pieces });
    expect(await game.page.locator('.golf-board [data-wall]').count()).toBe(5);
    await game.pull(from, { x: 0, y: FULL_PULL });
    const box = (await game.page
      .locator('.golf-board circle[stroke-dasharray="5 6"]')
      .boundingBox())!;
    // The wall's line is at 620, half its thickness is 8 and the cap's radius 32.
    const contact = await game.onScreen({ x: 240, y: 660 });
    expect(Math.abs(box.y + box.height / 2 - contact.y)).toBeLessThan(2);
    await game.page.mouse.up();
    await game.page.getByText('Waiting for Sam…').waitFor();
    // It bounced off.
    expect((await game.drawn())[0]!.y).toBeGreaterThan(660);
  });

  it('sends nothing when it is not my turn, nor from the other cap', async (test) => {
    const theirs = await start(test, { turn: 1 });
    await theirs.pull(CAPS[0]!, { x: 0, y: 60 });
    await theirs.page.mouse.up();
    const mine = await start(test);
    await mine.pull(CAPS[1]!, { x: 0, y: 60 });
    await mine.page.mouse.up();
    await mine.page.waitForTimeout(400);
    expect([...theirs.sent, ...mine.sent]).toEqual([]);
  });
});

describe.concurrent('what the player sees', () => {
  it('rolls the ball that moves, which stays as it stopped', async (test) => {
    const game = await start(test);
    const before = [await game.stripe(0), await game.stripe(1)];
    await game.shoot(CAPS[0]!, { x: 0, y: HALF_PULL });
    await game.page.getByText('Waiting for Sam…').waitFor();
    const after = await game.stripe(0);
    expect(after).not.toBe(before[0]);
    expect(await game.stripe(1)).toBe(before[1]);
    await game.backend.opponentMoves({ dx: 32, dy: 0 });
    await game.ready();
    expect(await game.stripe(0)).toBe(after);
  });

  it('sinks a cap in the water and puts it back', async (test) => {
    const from = { x: 300, y: 660 };
    const pieces: Pieces = [from, FAR, { x: 100, y: 500 }, { x: 500, y: 700 }];
    const game = await start(test, { pieces });
    await game.shoot(from, { x: 0, y: HALF_PULL });
    await game.page.locator('[data-dropping="water"]').waitFor();
    await game.page.getByText('Waiting for Sam…').waitFor();
    expect(await game.drawn()).toEqual({ ...pieces });
  });

  it('gives the other a last shot when the starter holes, and then the result', async (test) => {
    const game = await start(test, { pieces: lined });
    await game.shoot(LINED_UP, { x: 0, y: HALF_PULL });
    await game.page.locator('[data-dropping="hole"]').waitFor();
    await game.page.getByText('A ball is in: one last shot to draw').waitFor();
    expect(Object.keys(await game.drawn())).toEqual(['0', '1', '3']);
    await game.backend.opponentMoves({ dx: 200, dy: 0 });
    await game.page.getByText('Shot in play…').waitFor();
    expect(await game.page.getByText('You win!').count()).toBe(0);
    await game.page.getByText('You win!').waitFor();
  });

  it('asks for the last shot, and says who won only after the ball drops', async (test) => {
    const [cap, far, ball] = lined;
    const reply = await start(
      test,
      {
        pieces: [far, cap, null, ball],
        turn: 1,
        shots: 1,
        last: { seat: 0, dx: 0, dy: -500, before: lined },
      },
      1,
    );
    await reply.page.getByText('Last shot: hole your ball to draw').waitFor();
    await reply.shoot(LINED_UP, { x: 0, y: HALF_PULL });
    await reply.page.locator('[data-dropping="hole"]').waitFor();
    expect(await reply.page.getByText('Draw! 🤝').count()).toBe(0);
    await reply.page.getByText('Draw! 🤝').waitFor();
  });

  it('gives it to the nearest ball after the last shot', async (test) => {
    const pieces: Pieces = [{ x: 100, y: 900 }, FAR, { x: 300, y: 300 }, { x: 300, y: 700 }];
    const game = await start(test, { pieces, starting: 1, shots: 2 * SHOT_LIMIT - 1 });
    await game.page.getByText('1 shot left').waitFor();
    await game.shoot({ x: 100, y: 900 }, { x: -30, y: 0 });
    await game.page.getByText('You win!').waitFor();
    await game.page.getByText('No ball went in: the nearest one wins').waitFor();
  });

  it('rings the bot’s cap before its reply', async (test) => {
    const game = await start(test, {}, 0, 'hard', nudger);
    await game.shoot(CAPS[0]!, { x: 0, y: HALF_PULL });
    await game.page.locator('[data-piece="1"] [data-bot-highlight]').waitFor();
    await game.page.getByText('Bot’s shot…').waitFor();
    await game.ready();
    expect(await game.drawn()).toEqual({ ...game.saved().pieces });
    expect(game.sent).toHaveLength(1);
  });

  it('plays against the real bot, which answers each shot', async (test) => {
    // The maze, where nobody can hole in two shots.
    const game = await start(test, { hole: 4 }, 0, 'hard');
    await game.page.getByText('Bot (Hard)').waitFor();
    for (const shots of [2, 4]) {
      await game.shoot(game.saved().pieces[0], { x: 0, y: HALF_PULL });
      await game.page.getByText('Bot’s shot…').waitFor();
      await game.ready();
      expect(game.saved().shots).toBe(shots);
      expect(await game.score(1)).toBe(`Shots ${shots / 2} of ${SHOT_LIMIT}`);
      expect(await game.drawn()).toEqual({ ...game.saved().pieces });
    }
  });
});
