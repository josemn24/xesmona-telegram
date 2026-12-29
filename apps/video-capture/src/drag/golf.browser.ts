// Shooting in Cap Golf, in the real Mini App. The pull itself is Cap Football's, tested in
// drag.browser.ts: this checks what Cap Golf adds, from the tee and the walls to several shots in a
// row and the end of a hole.
import { SHOT_LIMIT, capGolf, initialState, type Point, type State } from '@xesmona/games/cap-golf';
import { chromium, webkit, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi, type TestContext } from 'vitest';
import { Backend, type AnyEngine, type Match } from '../backend';
import { openMatch } from '../open';
import { startMiniApp, type DevServer } from '../servers';

const inWebKit = process.env.DRAG_BROWSER === 'webkit';
// The board as the player knows it, written here on purpose: the test must not follow the code.
const DRAWN = 632;
const MARGIN = 16;
const TEES = [
  { x: 160, y: 900 },
  { x: 110, y: 900 },
];
const FULL_PULL = 64;
/** Pulls about half the strength: from `NEAR`, it holes the cap. */
const HALF_PULL = 44;
const NEAR = { x: 430, y: 350 };
/** A bot that only gives its cap a nudge, so it takes every shot it can in one save. */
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
  /** The caps drawn, by seat. */
  const drawn = () =>
    page.locator('.golf-board [data-cap]').evaluateAll((all) =>
      Object.fromEntries(
        all.map((piece) => {
          const [x, y] = piece.getAttribute('transform')!.match(/-?[\d.]+/g)!;
          return [piece.getAttribute('data-cap')!, { x: Number(x), y: Number(y) }];
        }),
      ),
    );
  /** My turn, with nothing left to play. */
  const ready = () => page.locator('.golf-ready').waitFor({ timeout: 20_000 });
  const score = (seat: number) => page.locator(`[data-score="${seat}"]`).innerText();
  const card = page.locator('[data-scorecard]');
  return { page, backend, sent, saved, onScreen, pull, shoot, drawn, ready, score, card };
}

describe.concurrent('shooting in Cap Golf', () => {
  for (const you of [0, 1] as const) {
    it(`sends seat ${you}'s shot from the tee, the same way round for both`, async (test) => {
      const game = await start(test, { turn: you }, you);
      expect(await game.drawn()).toEqual({ [you]: TEES[0] });
      await game.shoot(TEES[0]!, { x: 0, y: FULL_PULL + 1 });
      const [move] = game.sent;
      expect(Object.keys(move!).sort()).toEqual(['dx', 'dy']);
      expect(move!.dy).toBeLessThan(-990);
      expect(Math.abs(move!.dx)).toBeLessThan(18);
      await game.page
        .getByText('Waiting for Sam…')
        .or(game.page.getByText('Waiting for Alex…'))
        .waitFor();
      expect(await game.score(you)).toBe('This hole 1 · Total 1');
    });
  }

  it('shows the path up to the wall next to the tee', async (test) => {
    const game = await start(test, { hole: 1 });
    await game.pull(TEES[1]!, { x: -FULL_PULL, y: 0 });
    const ring = game.page.locator('.golf-board circle[stroke-dasharray="5 6"]');
    const box = (await ring.boundingBox())!;
    // The wall is at 230, 8 thick on each side, and the cap's radius is 32.
    const contact = await game.onScreen({ x: 190, y: 900 });
    expect(Math.abs(box.x + box.width / 2 - contact.x)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - contact.y)).toBeLessThan(2);
    await game.page.mouse.up();
    await vi.waitFor(() => expect(game.sent).toHaveLength(1));
  });

  it('shoots again and again once the other has finished', async (test) => {
    const from = { x: 200, y: 800 };
    const game = await start(test, { caps: [from, null], finished: [false, true] });
    await game.page.getByText('you finish it alone').or(game.page.getByText('Pull back')).waitFor();
    await game.shoot(from, { x: -30, y: 0 });
    await game.ready();
    await game.shoot(game.saved().caps[0]!, { x: -30, y: 0 });
    await game.ready();
    expect(await game.drawn()).toEqual({ 0: game.saved().caps[0] });
    expect(await game.score(0)).toBe('This hole 2 · Total 2');
  });

  it('sends nothing when it is not my turn', async (test) => {
    const game = await start(test, { turn: 1 });
    await game.pull(TEES[0]!, { x: 0, y: 60 });
    await game.page.mouse.up();
    await game.page.waitForTimeout(400);
    expect(game.sent).toEqual([]);
  });
});

describe.concurrent('what the player sees', () => {
  it('sinks a cap in the water and puts it back', async (test) => {
    const from = { x: 100, y: 700 };
    const game = await start(test, { caps: [from, null] });
    await game.shoot(from, { x: 0, y: FULL_PULL });
    await game.page.locator('[data-dropping="water"]').waitFor();
    await game.page.getByText('Waiting for Sam…').waitFor();
    expect(await game.drawn()).toEqual({ 0: from });
    expect(await game.score(0)).toBe('This hole 1 · Total 1');
  });

  it('ends a hole with both scores and goes on to the next', async (test) => {
    const game = await start(test, {
      caps: [NEAR, null],
      finished: [false, true],
      strokes: [
        [2, 0, 0],
        [4, 0, 0],
      ],
      shots: 6,
    });
    await game.shoot(NEAR, { x: 0, y: HALF_PULL });
    await game.page.locator('[data-dropping="hole"]').waitFor();
    expect(await game.score(0)).toBe('This hole 2 · Total 2');
    await game.card.waitFor();
    expect(await game.card.innerText()).toMatch(/Hole 1 finished[^]*Alex[^]*3\s+–\s+–\s+3[^]*Sam/);
    expect(await game.score(0)).toBe('This hole 3 · Total 3');
    await game.page.getByText('Waiting for Sam…').waitFor();
    expect(await game.card.count()).toBe(0);
    expect(await game.score(0)).toBe('This hole 0 · Total 3');
    await game.page.getByText('Hole 2 of 3').waitFor();
    // Sam starts the second hole.
    await game.backend.opponentMoves({ dx: 0, dy: -500 });
    await game.page.getByText('Shot in play…').waitFor();
    await game.ready();
    expect(Object.keys(await game.drawn())).toEqual(['0', '1']);
  });

  it('plays every shot the bot took in one save, into the next hole', async (test) => {
    const game = await start(test, { caps: [NEAR, null] }, 0, 'hard', nudger);
    await game.shoot(NEAR, { x: 0, y: HALF_PULL });
    await vi.waitFor(() =>
      expect(game.saved()).toMatchObject({ hole: 1, shots: SHOT_LIMIT + 2, turn: 0 }),
    );
    // Its score goes up one by one.
    for (const n of [1, 2, SHOT_LIMIT])
      await vi.waitFor(
        async () => expect(await game.score(1)).toBe(`This hole ${n} · Total ${n}`),
        {
          timeout: 15_000,
          interval: 20,
        },
      );
    await game.card.waitFor();
    await game.page.locator('[data-bot-highlight]').waitFor();
    await game.ready();
    expect(await game.score(1)).toBe(`This hole 1 · Total ${SHOT_LIMIT + 1}`);
    expect((await game.drawn())[1]).toEqual(game.saved().caps[1]);
    expect(game.sent).toHaveLength(1);
  });

  it('watches the real bot finish the last hole alone, to the final score', async (test) => {
    const from = { x: 300, y: 300 };
    const game = await start(
      test,
      {
        hole: 2,
        // The bot is behind a wall of the alley, so one shot isn't enough.
        caps: [from, { x: 60, y: 60 }],
        strokes: [
          [2, 3, 1],
          [2, 3, 1],
        ],
        shots: 12,
      },
      0,
      'hard',
    );
    await game.page.getByText('Bot (Hard)').waitFor();
    await game.shoot(from, { x: 0, y: HALF_PULL });
    await vi.waitFor(() => expect(capGolf.outcome(game.saved())).not.toBeNull());
    const { shots, strokes } = game.saved();
    expect(shots).toBeGreaterThan(14);
    await game.page.locator('[data-cap="1"] [data-bot-highlight]').waitFor();
    await game.page.getByText('Bot’s shot…').waitFor();
    expect(await game.card.count()).toBe(0);
    await game.card.waitFor({ timeout: 20_000 });
    await game.page.getByText('You win!').waitFor();
    expect(await game.score(0)).toBe('This hole 2 · Total 7');
    expect(await game.score(1)).toBe(`This hole ${strokes[1][2]} · Total ${5 + strokes[1][2]!}`);
    expect(game.sent).toHaveLength(1);
  });

  it('says who won only after the last cap drops, with the final score', async (test) => {
    const from = { x: 300, y: 300 };
    const game = await start(test, {
      hole: 2,
      caps: [from, null],
      finished: [false, true],
      strokes: [
        [2, 3, 1],
        [2, 4, 3],
      ],
      shots: 15,
    });
    await game.shoot(from, { x: 0, y: HALF_PULL });
    await game.page.locator('[data-dropping="hole"]').waitFor();
    expect(await game.page.getByText('You win!').count()).toBe(0);
    await game.page.getByText('You win!').waitFor();
    expect(await game.card.innerText()).toMatch(/Final score[^]*2\s+3\s+2\s+7[^]*2\s+4\s+3\s+9/);
  });
});
