// Shooting in Cap Football, from the finger to the move the server gets, in the real Mini App
// (docs/plans/cap-football-safety-net.md). Chromium by default; DRAG_BROWSER=webkit for the engine
// Telegram uses on iPhone.
import { caps, KICKOFF_MAX_SHOT, MAX_SHOT, type Point, type State } from '@xesmona/games/caps';
import { chromium, webkit, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi, type TestContext } from 'vitest';
import { Backend, type Match } from '../backend';
import { openMatch } from '../open';
import { startMiniApp, type DevServer } from '../servers';

const inWebKit = process.env.DRAG_BROWSER === 'webkit';
const SCREEN = { width: 390, height: 844 };

// The pitch as the player knows it, written here on purpose: the test must not follow the code.
const DRAWN_WIDTH = 632;
const MARGIN = { x: 16, y: 50 };
const PITCH = { width: 600, height: 1000 };
const CAP_RADIUS = 32;
/** CSS pixels from the cap's centre to full power, and how power grows on the way. */
const FULL_PULL = 64;
const EXPONENT = 1.2;

const OPEN = 1;
const AT_WALL = 3;
const open: State = {
  caps: [
    { x: 300, y: 928 },
    { x: 200, y: 760 },
    { x: 420, y: 800 },
    { x: 32, y: 600 },
    { x: 420, y: 620 },
    { x: 300, y: 72 },
    { x: 400, y: 240 },
    { x: 180, y: 200 },
    { x: 568, y: 400 },
    { x: 180, y: 380 },
  ],
  ball: { x: 300, y: 500 },
  formations: ['balanced', 'balanced'],
  formationSeed: 1277199998,
  isKickoff: false,
  score: [0, 0],
  timeouts: [0, 0],
  shots: 18,
  starting: 0,
  turn: 0,
  last: null,
};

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

/**
 * A match on screen, ready to shoot when it is the player's turn. Each has a browser context of its
 * own, so the tests run side by side.
 */
async function start(
  { onTestFinished }: Pick<TestContext, 'onTestFinished'>,
  state: Partial<State> = {},
  you: Match['you'] = 0,
) {
  const context = await browser.newContext({
    viewport: SCREEN,
    hasTouch: true,
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  const errors: string[] = [];
  onTestFinished(async () => {
    // The last requests go nowhere, and the backend finishes the ones it was answering.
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
  // A browser has no haptics: the page counts the light taps it would ask for.
  await page.route('**/src/telegram.ts*', async (route) => {
    const response = await route.fetch();
    const code = await response.text();
    const counted = code.replace(
      /export const tap = [^;]*;/,
      'export const tap = () => { window.taps = (window.taps ?? 0) + 1; };',
    );
    if (counted === code) errors.push('The taps are not counted');
    await route.fulfill({ response, body: counted });
  });
  const match: Match = {
    engine: caps,
    state: { ...open, ...state },
    players: ['Alex', 'Sam'],
    you,
  };
  const backend = new Backend(match);
  await openMatch(page, server.url, backend, match);
  await page.locator('.caps-field').waitFor();
  // The entrance animations end and the first refresh arrives.
  await page.waitForTimeout(800);

  const board = () => backend.state as State;
  const field = async () => {
    const box = await page.locator('.caps-field').boundingBox();
    if (!box) throw new Error('The pitch is not on screen');
    return { ...box, scale: box.width / DRAWN_WIDTH };
  };
  /** Where a point of the pitch is on screen now; seat 1 sees it turned round. */
  const onScreen = async ({ x, y }: Point) => {
    const box = await field();
    const shown = you === 1 ? { x: PITCH.width - x, y: PITCH.height - y } : { x, y };
    return {
      x: box.x + (shown.x + MARGIN.x) * box.scale,
      y: box.y + (shown.y + MARGIN.y) * box.scale,
    };
  };
  const cap = (index: number) => onScreen(board().caps[you * 5 + index]!);
  /** What is drawn, in pitch coordinates. */
  const drawn = () =>
    page.locator('.caps-field [data-cap]').evaluateAll((pieces) =>
      pieces.map((piece) => {
        const [x, y] = piece.getAttribute('transform')!.match(/-?[\d.]+/g)!;
        return { x: Number(x), y: Number(y) };
      }),
    );
  /** The player may shoot: their caps glow. */
  const ready = () => page.locator('.caps-ready').first().waitFor();
  const taps = () => page.evaluate(() => (window as { taps?: number }).taps ?? 0);
  return { page, backend, sent, board, field, onScreen, cap, drawn, ready, taps };
}
type Game = Awaited<ReturnType<typeof start>>;

/**
 * Pulls `pull` CSS pixels away from the cap's centre, having pressed `grab` away from it. The finger
 * ends on a whole pixel, because WebKit drops the fractions and a pixel is some 25 units of power.
 * Returns the pull it really made.
 */
async function pullCap(game: Game, index: number, pull: Point, grab: Point = { x: 0, y: 0 }) {
  const { mouse } = game.page;
  const from = await game.cap(index);
  await mouse.move(from.x + grab.x, from.y + grab.y);
  await mouse.down();
  // An edge zoom moves the cap for 160 ms: aim from where it ends up.
  await game.page.waitForTimeout(250);
  const centre = await game.cap(index);
  const finger = { x: Math.round(centre.x + pull.x), y: Math.round(centre.y + pull.y) };
  await mouse.move(finger.x, finger.y, { steps: 8 });
  return { x: finger.x - centre.x, y: finger.y - centre.y };
}
/** The Mini App has sent a move. `expect.poll` doesn't work in tests that run side by side. */
const sentOne = (game: Game) => vi.waitFor(() => expect(game.sent).toHaveLength(1));
async function shoot(game: Game, index: number, pull: Point, grab?: Point) {
  await pullCap(game, index, pull, grab);
  await game.page.mouse.up();
  await sentOne(game);
  return game.sent[0]!;
}

/** Within 1° and 1%: fonts and rounding move the pitch by fractions of a pixel. */
function expectShot(move: { dx: number; dy: number }, direction: Point, power: number) {
  const length = Math.hypot(move.dx, move.dy);
  expect(length).toBeGreaterThan(power * 0.99);
  expect(length).toBeLessThan(power * 1.01);
  const cosine =
    (move.dx * direction.x + move.dy * direction.y) /
    (length * Math.hypot(direction.x, direction.y));
  expect(cosine).toBeGreaterThan(Math.cos(Math.PI / 180));
}
/** Lets go after a `pull` short of full power: it grows from the cap's edge along the curve. */
async function expectCurve(game: Game, pull: Point) {
  const edge = CAP_RADIUS * (await game.field()).scale;
  await game.page.mouse.up();
  await sentOne(game);
  const fraction = (Math.hypot(pull.x, pull.y) - edge) / (FULL_PULL - edge);
  expectShot(game.sent[0]!, { x: -pull.x, y: -pull.y }, fraction ** EXPONENT * MAX_SHOT);
}
async function expectNoShot(game: Game) {
  await game.page.waitForTimeout(400);
  expect(game.sent).toEqual([]);
}

/** Which way the x axis of a drawing points on screen, whatever turns it. */
const heading = (game: Game, selector: string) =>
  game.page.locator(selector).evaluate((shape) => {
    const { a, b } = (shape as SVGGraphicsElement).getScreenCTM()!;
    return (Math.atan2(b, a) * 180) / Math.PI;
  });
const ARROW = '.caps-field path[d^="M35 -5"]';
const RING = '.caps-field circle[stroke-dasharray="5 6"]';
const DOTS = '.caps-field line[stroke-dasharray="1 13"]';

const PULL = { x: 30, y: 50 };
const AWAY = { x: -30, y: -50 };
const pulled = (length: number) => ({
  x: (PULL.x * length) / Math.hypot(PULL.x, PULL.y),
  y: (PULL.y * length) / Math.hypot(PULL.x, PULL.y),
});

describe.concurrent('shooting', () => {
  it('sends one shot away from the pull, and shows where it ends', async (test) => {
    const game = await start(test);
    const move = await shoot(game, OPEN, pulled(FULL_PULL + 1));
    expect(move.cap).toBe(OPEN);
    expectShot(move, AWAY, MAX_SHOT);
    await vi.waitFor(async () => expect(await game.drawn()).toEqual(game.board().caps), {
      timeout: 12_000,
    });
    expect(game.sent).toHaveLength(1);
  });

  it('gives the power of the curve, up to the full pull', async (test) => {
    for (const length of [35, 50, 63]) {
      const game = await start(test);
      await expectCurve(game, await pullCap(game, OPEN, pulled(length)));
    }
  });

  it('never goes over full power', async (test) => {
    const game = await start(test);
    expectShot(await shoot(game, OPEN, pulled(120)), AWAY, MAX_SHOT);
    const { dx, dy } = game.sent[0]!;
    expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(MAX_SHOT);
  });

  it('limits the kick-off and says so', async (test) => {
    const game = await start(test, { isKickoff: true });
    await pullCap(game, OPEN, pulled(FULL_PULL));
    await game.page.locator('.caps-field text', { hasText: 'MAX' }).waitFor();
    await game.page.mouse.up();
    await sentOne(game);
    expectShot(game.sent[0]!, AWAY, KICKOFF_MAX_SHOT);
  });

  it('turns the shot round for seat 1', async (test) => {
    const game = await start(test, { turn: 1 }, 1);
    const move = await shoot(game, OPEN, pulled(FULL_PULL + 1));
    expect(move.cap).toBe(OPEN);
    expectShot(move, PULL, MAX_SHOT);
  });

  it('makes room to pull a cap that is against the wall', async (test) => {
    const game = await start(test);
    const before = await game.field();
    await pullCap(game, AT_WALL, { x: -FULL_PULL - 1, y: 0 });
    expect((await game.field()).scale).toBeLessThan(before.scale * 0.95);
    // The finger is still on the screen.
    expect((await game.cap(AT_WALL)).x - FULL_PULL - 1).toBeGreaterThan(0);
    await game.page.mouse.up();
    await sentOne(game);
    expect(game.sent[0]!.cap).toBe(AT_WALL);
    expectShot(game.sent[0]!, { x: 1, y: 0 }, MAX_SHOT);
    await vi.waitFor(async () => expect((await game.field()).scale).toBeCloseTo(before.scale, 3));
  });

  it('measures the pull from the centre when the cap is grabbed by its rim', async (test) => {
    const game = await start(test);
    const { scale } = await game.field();
    const rim = { x: -0.8 * CAP_RADIUS * scale, y: 0 };
    await expectCurve(game, await pullCap(game, OPEN, pulled(50), rim));
  });

  it('makes room at the wall seat 1 sees', async (test) => {
    const game = await start(test, { turn: 1 }, 1);
    const before = await game.field();
    await pullCap(game, AT_WALL, { x: -FULL_PULL - 1, y: 0 });
    expect((await game.field()).scale).toBeLessThan(before.scale * 0.95);
    expect((await game.cap(AT_WALL)).x - FULL_PULL - 1).toBeGreaterThan(0);
    await game.page.mouse.up();
    await sentOne(game);
    expectShot(game.sent[0]!, { x: -1, y: 0 }, MAX_SHOT);
  });

  it('keeps the pull when the finger leaves the pitch', async (test) => {
    const caps = open.caps.map((p, i) => (i === OPEN ? { x: 130, y: 60 } : p));
    const game = await start(test, { caps });
    await pullCap(game, OPEN, { x: 0, y: -140 });
    const { x, y } = await game.cap(OPEN);
    const outside = await game.page.evaluate(
      ([x, y]) => !document.elementFromPoint(x!, y!)?.closest('.caps-stadium'),
      [x, y - 140],
    );
    expect(outside).toBe(true);
    await game.page.mouse.up();
    await sentOne(game);
    expectShot(game.sent[0]!, { x: 0, y: 1 }, MAX_SHOT);
  });
});

describe.concurrent('what the player sees and feels', () => {
  for (const you of [0, 1] as const) {
    it(`points the arrow and rings the first contact for seat ${you}`, async (test) => {
      // The player's cap is 160 units below the ball as they see it, with nothing in between.
      const [cap, ball, contact] = [
        { x: 200, y: 760 },
        { x: 200, y: 600 },
        { x: 200, y: 650 },
      ].map(({ x, y }) => (you === 0 ? { x, y } : { x: 600 - x, y: 1000 - y })) as [
        Point,
        Point,
        Point,
      ];
      const caps = open.caps.map((p, i) => (i === you * 5 + OPEN ? cap : p));
      const game = await start(test, { caps, ball, turn: you }, you);
      expect(await game.page.locator(ARROW).count()).toBe(0);
      await pullCap(game, OPEN, { x: 0, y: 50 });
      // Straight up the screen, away from the finger.
      expect(Math.abs((await heading(game, ARROW)) + 90)).toBeLessThan(1);
      const ring = (await game.page.locator(RING).boundingBox())!;
      const expected = await game.onScreen(contact);
      expect(Math.abs(ring.x + ring.width / 2 - expected.x)).toBeLessThan(2);
      expect(Math.abs(ring.y + ring.height / 2 - expected.y)).toBeLessThan(2);
      expect(await game.page.locator(DOTS).count()).toBe(1);
      await game.page.mouse.up();
      await sentOne(game);
    });
  }

  it('shows MAX upright to seat 1', async (test) => {
    const game = await start(test, { isKickoff: true, turn: 1 }, 1);
    await pullCap(game, OPEN, pulled(FULL_PULL));
    const badge = '.caps-field text';
    await game.page.locator(badge, { hasText: 'MAX' }).waitFor();
    expect(Math.abs(await heading(game, badge))).toBeLessThan(1);
  });

  it('gives one haptic per drag at the kick-off limit, and none in open play', async (test) => {
    const [kickoff, play] = await Promise.all([start(test, { isKickoff: true }), start(test)]);
    for (const drag of [1, 2]) {
      // Eight steps on the way there, then more past the limit.
      await pullCap(kickoff, OPEN, pulled(FULL_PULL));
      const { x, y } = await kickoff.cap(OPEN);
      await kickoff.page.mouse.move(x + 40, y + 70, { steps: 4 });
      expect(await kickoff.taps()).toBe(drag);
      await kickoff.page.mouse.move(x, y);
      await kickoff.page.mouse.up();
    }
    await pullCap(play, OPEN, pulled(120));
    expect(await play.taps()).toBe(0);
  });

  it('puts everything back when the pull is taken back', async (test) => {
    const game = await start(test);
    const before = await game.field();
    await pullCap(game, AT_WALL, { x: -50, y: 0 });
    expect(await game.page.locator(ARROW).count()).toBe(1);
    const { x, y } = await game.cap(AT_WALL);
    await game.page.mouse.move(x, y);
    expect(await game.page.locator(ARROW).count()).toBe(0);
    await game.page.mouse.up();
    await vi.waitFor(async () => expect((await game.field()).scale).toBeCloseTo(before.scale, 3));
    await expectNoShot(game);
  });
});

describe.concurrent('not shooting', () => {
  it('ignores a tap and a cap brought back', async (test) => {
    const game = await start(test);
    const { x, y } = await game.cap(OPEN);
    await game.page.mouse.click(x, y);
    await expectNoShot(game);
    await pullCap(game, OPEN, pulled(60));
    await game.page.mouse.move(x + 5, y + 5, { steps: 4 });
    await game.page.mouse.up();
    await expectNoShot(game);
  });

  it("ignores a drag from an opponent's cap or from the grass", async (test) => {
    const game = await start(test);
    for (const place of [open.caps[6]!, { x: 100, y: 480 }]) {
      const { x, y } = await game.onScreen(place);
      await game.page.mouse.move(x, y);
      await game.page.mouse.down();
      await game.page.mouse.move(x + 40, y + 60, { steps: 6 });
      await game.page.mouse.up();
    }
    await expectNoShot(game);
  });

  it('ignores the right mouse button', async (test) => {
    const game = await start(test);
    const { x, y } = await game.cap(OPEN);
    await game.page.mouse.move(x, y);
    await game.page.mouse.down({ button: 'right' });
    await game.page.mouse.move(x + 30, y + 50, { steps: 4 });
    expect(await game.page.locator(ARROW).count()).toBe(0);
    await game.page.mouse.up({ button: 'right' });
    await expectNoShot(game);
  });

  it('drops the drag when the board changes under it', async (test) => {
    const game = await start(test);
    await pullCap(game, OPEN, pulled(50));
    const caps = open.caps.map((p, i) => (i === 0 ? { x: 340, y: 900 } : p));
    game.backend.jumpTo({ ...open, caps, shots: 20 } as State);
    await vi.waitFor(async () => expect(await game.drawn()).toEqual(caps));
    const { x, y } = await game.cap(OPEN);
    await game.page.mouse.move(x + 30, y + 52, { steps: 3 });
    expect(await game.page.locator(ARROW).count()).toBe(0);
    await game.page.mouse.up();
    await expectNoShot(game);
    expectShot(await shoot(game, OPEN, pulled(FULL_PULL + 1)), AWAY, MAX_SHOT);
  });

  it("waits for the opponent's shot to play out", async (test) => {
    const game = await start(test, { turn: 1 });
    await pullCap(game, OPEN, pulled(60));
    await game.page.mouse.up();
    const before = game.board().caps;
    await game.backend.opponentMoves({ cap: 1, dx: -300, dy: 800 });
    const after = game.board().caps;
    expect(after).not.toEqual(before);
    // Playing: neither the first position nor the last one, and no shot.
    await vi.waitFor(async () => {
      const now = await game.drawn();
      expect(now).not.toEqual(before);
      expect(now).not.toEqual(after);
    });
    const { x, y } = await game.onScreen(before[OPEN]!);
    await game.page.mouse.move(x, y);
    await game.page.mouse.down();
    await game.page.mouse.move(x + 30, y + 50, { steps: 3 });
    await game.page.mouse.up();
    expect(game.sent).toEqual([]);
    await game.ready();
    expect(await game.drawn()).toEqual(after);
    await shoot(game, OPEN, pulled(FULL_PULL + 1));
  });
});

// Playwright has real touches with a drag only through Chromium's own protocol.
describe.skipIf(inWebKit)('with a finger', { concurrent: true }, () => {
  async function touch(page: Page) {
    const session = await page.context().newCDPSession(page);
    return (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', at?: Point) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  }

  it('shoots like the mouse', async (test) => {
    const game = await start(test);
    const send = await touch(game.page);
    const { x, y } = await game.cap(OPEN);
    const { x: px, y: py } = pulled(FULL_PULL + 1);
    await send('touchStart', { x, y });
    for (const t of [0.25, 0.5, 0.75, 1]) await send('touchMove', { x: x + px * t, y: y + py * t });
    await send('touchEnd');
    await sentOne(game);
    expect(game.sent[0]!.cap).toBe(OPEN);
    expectShot(game.sent[0]!, AWAY, MAX_SHOT);
  });

  it('leaves the cap with the first finger when a second one arrives', async (test) => {
    const game = await start(test);
    const session = await game.page.context().newCDPSession(game.page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: Point[]) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: touchPoints.map((at, id) => ({ ...at, id })),
      });
    const { x, y } = await game.cap(OPEN);
    const other = await game.cap(2);
    const { x: px, y: py } = pulled(FULL_PULL + 1);
    await send('touchStart', { x, y });
    await send('touchMove', { x: x + 15, y: y + 25 });
    await send('touchStart', { x: x + 15, y: y + 25 }, other);
    await send('touchMove', { x: x + px, y: y + py }, { x: other.x, y: other.y + 40 });
    await send('touchEnd');
    await sentOne(game);
    expect(game.sent[0]!.cap).toBe(OPEN);
    expectShot(game.sent[0]!, AWAY, MAX_SHOT);
  });

  it('drops a drag the system cancels, and takes the next one', async (test) => {
    const game = await start(test);
    const send = await touch(game.page);
    const { x, y } = await game.cap(OPEN);
    await send('touchStart', { x, y });
    await send('touchMove', { x: x + 30, y: y + 50 });
    await send('touchCancel');
    await expectNoShot(game);
    expectShot(await shoot(game, OPEN, pulled(FULL_PULL + 1)), AWAY, MAX_SHOT);
  });
});
