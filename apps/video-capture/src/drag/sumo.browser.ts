// Shooting in Cap Sumo, in the real Mini App. The pull itself is Cap Football's, tested in
// drag.browser.ts: this checks what Cap Sumo adds, from its own board to the replay of a shot.
import { capSumo, simulate, type Point, type State } from '@xesmona/games/cap-sumo';
import { chromium, webkit, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi, type TestContext } from 'vitest';
import { Backend, type Match } from '../backend';
import { openMatch } from '../open';
import { startMiniApp, type DevServer } from '../servers';

const inWebKit = process.env.DRAG_BROWSER === 'webkit';
// The board as the player knows it, written here on purpose: the test must not follow the code.
const DRAWN = 632;
const MARGIN = 16;
const SIZE = 600;
const FULL_PULL = 64;

const turned = (p: Point | null) => p && { x: SIZE - p.x, y: SIZE - p.y };
/** Each seat has lost its first cap; its number 1 faces the rival's, and its 2 is on the edge. */
const team: (Point | null)[] = [null, { x: 300, y: 400 }, { x: 4, y: 310 }, { x: 420, y: 480 }];
const open: State = { caps: [...team, ...team.map(turned)], shots: 8, turn: 0, last: null };
const FACING = 1;
const ON_EDGE = 2;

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
  const sent: { cap: number; dx: number; dy: number }[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/moves')) sent.push(request.postDataJSON().move);
  });
  const match: Match = {
    engine: capSumo,
    // The platform is still whole at shot 0, so the cap on the edge is on it.
    state: { ...open, shots: 0, ...state },
    players: ['Alex', 'Sam'],
    you,
    ...(bot && { bot }),
  };
  const backend = new Backend(match);
  await openMatch(page, server.url, backend, match);
  await page.locator('.sumo-board').waitFor();
  await page.waitForTimeout(800);

  const board = async () => {
    const box = (await page.locator('.sumo-board').boundingBox())!;
    return { ...box, scale: box.width / DRAWN };
  };
  const cap = async (index: number) => {
    const p = (backend.state as State).caps[you * 4 + index]!;
    const shown = you === 1 ? turned(p)! : p;
    const { x, y, scale } = await board();
    return { x: x + (shown.x + MARGIN) * scale, y: y + (shown.y + MARGIN) * scale };
  };
  const pull = async (index: number, by: Point) => {
    const from = await cap(index);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.waitForTimeout(250); // An edge zoom moves the cap.
    const centre = await cap(index);
    await page.mouse.move(centre.x + by.x, centre.y + by.y, { steps: 8 });
    return centre;
  };
  /** The caps on the board, as in the state: null for one that is out. */
  const drawn = async () => {
    const caps: (Point | null)[] = Array(8).fill(null);
    const pieces = await page.locator('.sumo-board [data-cap]').evaluateAll((all) =>
      all.map((piece) => {
        const [x, y] = piece.getAttribute('transform')!.match(/-?[\d.]+/g)!;
        return { i: Number(piece.getAttribute('data-cap')), x: Number(x), y: Number(y) };
      }),
    );
    for (const { i, x, y } of pieces) caps[i] = { x, y };
    return caps;
  };
  const atRest = () =>
    vi.waitFor(async () => expect(await drawn()).toEqual((backend.state as State).caps), {
      timeout: 12_000,
    });
  const sentOne = () => vi.waitFor(() => expect(sent).toHaveLength(1));
  return { page, backend, sent, board, pull, drawn, atRest, sentOne };
}

describe.concurrent('shooting in Cap Sumo', () => {
  for (const you of [0, 1] as const) {
    it(`sends seat ${you}'s shot with the cap's own number, and plays it to its end`, async (test) => {
      const game = await start(test, { turn: you }, you);
      expect(await game.page.locator('.sumo-ready').count()).toBe(3);
      await game.pull(FACING, { x: 0, y: FULL_PULL + 1 });
      await game.page.mouse.up();
      await game.sentOne();
      const [move] = game.sent;
      expect(move!.cap).toBe(FACING);
      // Up the screen for whoever is looking.
      expect(move!.dy * (you === 0 ? -1 : 1)).toBeGreaterThan(990);
      expect(Math.abs(move!.dx)).toBeLessThan(18);
      await game.atRest();
      await game.page
        .getByText('Waiting for Sam…')
        .or(game.page.getByText('Waiting for Alex…'))
        .waitFor();
    });
  }

  it('makes room to pull a cap that is on the edge', async (test) => {
    const game = await start(test);
    const { scale } = await game.board();
    const centre = await game.pull(ON_EDGE, { x: -FULL_PULL - 1, y: 0 });
    expect((await game.board()).scale).toBeLessThan(scale * 0.95);
    expect(centre.x - FULL_PULL - 1).toBeGreaterThan(0);
    await game.page.mouse.up();
    await game.sentOne();
    expect(game.sent[0]!.cap).toBe(ON_EDGE);
    expect(game.sent[0]!.dx).toBeGreaterThan(990);
  });

  it('sends nothing when the pull is taken back or it is not my turn', async (test) => {
    const [mine, theirs] = await Promise.all([start(test), start(test, { turn: 1 })]);
    const { x, y } = await mine.pull(FACING, { x: 0, y: 50 });
    await mine.page.mouse.move(x, y);
    await mine.page.mouse.up();
    await theirs.pull(FACING, { x: 0, y: 60 });
    await theirs.page.mouse.up();
    await mine.page.waitForTimeout(400);
    expect([...mine.sent, ...theirs.sent]).toEqual([]);
  });
});

describe.concurrent('what the player sees', () => {
  it('plays the rival’s shot, then lets me shoot', async (test) => {
    const game = await start(test, { turn: 1 });
    await game.backend.opponentMoves({ cap: FACING, dx: 0, dy: 600 });
    await game.page.getByText('Shot in play…').waitFor();
    expect(await game.page.locator('.sumo-ready').count()).toBe(0);
    await game.atRest();
    await game.page.getByText('Your turn').waitFor();
    expect(await game.page.locator('.sumo-ready').count()).toBe(3);
  });

  it('plays my shot and then the bot’s, showing first which cap it uses', async (test) => {
    const game = await start(test, {}, 0, 'hard');
    await game.page.getByText('Bot (Hard)').waitFor();
    await game.pull(FACING, { x: 0, y: 40 });
    await game.page.mouse.up();
    await game.page.getByText('Shot in play…').waitFor();
    await game.page.locator('[data-bot-highlight]').waitFor();
    await game.page.getByText('Bot’s shot…').waitFor();
    const { last, shots } = game.backend.state as State;
    expect(shots).toBe(2);
    // Only the cap it uses, and still where my shot left it.
    const marked = game.page.locator('[data-cap]:has([data-bot-highlight])');
    expect(await marked.count()).toBe(1);
    expect(await marked.getAttribute('data-cap')).toBe(String(4 + last!.cap));
    await game.atRest();
    await game.page.getByText('Your turn').waitFor();
    expect(game.sent).toHaveLength(1);
  });

  it('drops the last cap before saying who won', async (test) => {
    const caps = [{ x: 300, y: 140 }, null, null, null, { x: 300, y: 40 }, null, null, null];
    const shot = { seat: 0, cap: 0, dx: 0, dy: -1000 } as const;
    expect(simulate(caps, shot, 300).end[4]).toBeNull();
    const game = await start(test, { caps });
    await game.pull(0, { x: 0, y: FULL_PULL + 1 });
    await game.page.mouse.up();
    await game.page.locator('[data-falling="4"]').waitFor();
    expect(await game.page.getByText('You win!').count()).toBe(0);
    await game.page.getByText('You win!').waitFor();
    await game.page.getByLabel('0 caps left').waitFor();
  });

  it('shrinks the platform after the sixth shot, with the caps left outside', async (test) => {
    const game = await start(test, { shots: 5 });
    const radius = () => game.page.locator('[data-platform]').getAttribute('r');
    await game.page.getByText('Shrinks after this shot').waitFor();
    expect(await radius()).toBe('300');
    await game.pull(3, { x: 0, y: 40 });
    await game.page.mouse.up();
    await game.atRest();
    expect(await radius()).toBe('260');
    // Both caps on the edge are out.
    expect((await game.drawn()).map((p) => p === null)).toEqual([
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
    ]);
    await game.page.getByText('Shrinks in 6 shots').waitFor();
  });
});
