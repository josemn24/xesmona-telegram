import { describe, expect, it } from 'vitest';
import { inexactArithmetic } from '../caps/arithmetic';
import { START } from './engine';
import { GOLDEN_MATCHES, playMatch, ready } from './fixtures';
import golden from './golden.json';
import { HOLES } from './holes';
import { BALL, CAP, DEFAULTS, WALL, canRest, isIn, simulate, type Pieces } from './physics';

it('only uses reproducible arithmetic (ADR 0022)', () => {
  const sources = import.meta.glob('../**/*.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;
  const { files, problems } = inexactArithmetic('./physics.ts', sources);
  expect(files).toEqual(expect.arrayContaining(['../discs/index.ts', './holes.ts']));
  expect(problems).toEqual([]);
});

it('matches the recorded shots', () => {
  for (const { hole, seat, dx, dy, before, end, steps } of golden)
    expect(
      simulate(HOLES[hole]!, before as unknown as Pieces, { seat: seat as 0 | 1, dx, dy }),
    ).toMatchObject({
      end,
      steps,
    });
  // They are the matches that `playMatch` plays: record them again if the rules change on purpose.
  expect(golden).toHaveLength(
    GOLDEN_MATCHES.flatMap(([seed, hole]) => playMatch(seed, hole).slice(1)).length,
  );
});

describe('sand and edges', () => {
  /** A cap alone, with the rest out of its way. */
  const alone = (x: number, y: number): Pieces => [{ x, y }, START[1], { x: 40, y: 960 }, START[3]];
  it('slows on sand', () => {
    const slid = (y: number) => {
      const { end } = simulate(HOLES[0]!, alone(80, y), { seat: 0, dx: 300, dy: 0 });
      return end[0].x - 80;
    };
    // From inside the bunker, and from the grass below it.
    expect(slid(230)).toBeLessThan(0.7 * slid(650));
  });
  it('bounces caps and balls off the edges', () => {
    const cap = simulate(HOLES[0]!, alone(100, 650), { seat: 0, dx: -600, dy: 0 }).end[0];
    expect(cap.x).toBeGreaterThan(CAP);
    const pieces: Pieces = [{ x: 160, y: 650 }, START[1], { x: 80, y: 650 }, START[3]];
    const xs: number[] = [];
    simulate(HOLES[0]!, pieces, { seat: 0, dx: -700, dy: 0 }, DEFAULTS, (p) => xs.push(p[2]!.x));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(BALL);
    expect(Math.min(...xs)).toBeLessThan(BALL + 8);
    expect(xs.at(-1)).toBeGreaterThan(Math.min(...xs));
  });
});

describe('the hole and the water', () => {
  it('takes a slow ball and lets a fast one go past', () => {
    const drops = (catchSpeed: number) =>
      simulate(HOLES[0]!, ready(0), { seat: 0, dx: 0, dy: -500 }, { ...DEFAULTS, catchSpeed })
        .drops;
    expect(drops(DEFAULTS.catchSpeed)).toMatchObject([{ piece: 2, into: 'hole' }]);
    expect(drops(0.5)).toEqual([]);
  });
  it('sends back a cap that would cover the hole', () => {
    const pieces: Pieces = [{ x: 300, y: 300 }, START[1], START[2], START[3]];
    let covered = 0;
    for (let dy = -40; dy >= -600; dy -= 5) {
      const { end } = simulate(HOLES[0]!, pieces, { seat: 0, dx: 0, dy });
      expect(canRest(HOLES[0]!, end[0], CAP)).toBe(true);
      if (end[0].x === 300 && end[0].y === 300) covered++;
    }
    expect(covered).toBeGreaterThan(0);
  });
  it('sends back a ball or a cap that goes into the water', () => {
    const ball: Pieces = [{ x: 300, y: 700 }, START[1], { x: 300, y: 600 }, START[3]];
    const hit = simulate(HOLES[0]!, ball, { seat: 0, dx: 0, dy: -400 });
    expect(hit.drops).toMatchObject([{ piece: 2, into: 'water' }]);
    // The cap has stopped where the ball was, so it goes beside it.
    expect(Math.hypot(hit.end[2]!.x - 300, hit.end[2]!.y - 600)).toBeLessThan(50);
    const cap: Pieces = [{ x: 300, y: 660 }, START[1], { x: 100, y: 500 }, START[3]];
    const own = simulate(HOLES[0]!, cap, { seat: 0, dx: 0, dy: -400 });
    expect(own.drops).toMatchObject([{ piece: 0, into: 'water' }]);
    expect(own.end).toEqual(cap);
  });
});

describe('walls', () => {
  const wall = { from: { x: 240, y: 480 }, to: { x: 360, y: 480 } };
  const { from, to } = wall;
  const walled = { ...HOLES[0]!, walls: [wall], sand: [], water: [] };
  /** How near a point is to the wall, which is horizontal. */
  const away = (p: { x: number; y: number }) =>
    Math.hypot(p.x - Math.min(to.x, Math.max(from.x, p.x)), p.y - from.y);
  it('stops caps and balls, which bounce off, even at full speed', () => {
    for (let dx = -300; dx <= 300; dx += 60) {
      const pieces: Pieces = [{ x: 300, y: 700 }, START[1], { x: 300, y: 600 }, START[3]];
      const nearest = [Infinity, Infinity];
      simulate(walled, pieces, { seat: 0, dx, dy: -900 }, DEFAULTS, ([cap, , ball]) => {
        nearest[0] = Math.min(nearest[0]!, away(cap!));
        if (ball) nearest[1] = Math.min(nearest[1]!, away(ball));
      });
      expect(nearest[0]).toBeGreaterThan(CAP + WALL - 0.01);
      expect(nearest[1]).toBeGreaterThan(BALL + WALL - 0.01);
    }
  });
  it('turns back what hits it straight on', () => {
    const pieces: Pieces = [{ x: 300, y: 560 }, START[1], START[2], START[3]];
    const { end } = simulate(walled, pieces, { seat: 0, dx: 0, dy: -900 });
    expect(end[0].x).toBe(300);
    expect(end[0].y).toBeGreaterThan(from.y + CAP + WALL);
  });
});

it('has round corners on sand and water, except on the edge of the board', () => {
  const pond = { left: 200, top: 400, right: 400, bottom: 600 };
  expect(isIn({ x: 300, y: 400 }, pond)).toBe(true);
  expect(isIn({ x: 300, y: 399 }, pond)).toBe(false);
  expect(isIn({ x: 205, y: 405 }, pond)).toBe(false);
  expect(isIn({ x: 215, y: 415 }, pond)).toBe(true);
  const lake = { ...pond, left: 0 };
  expect(isIn({ x: 1, y: 401 }, lake)).toBe(true);
  expect(isIn({ x: 395, y: 405 }, lake)).toBe(false);
});
