import { describe, expect, it } from 'vitest';
import { inexactArithmetic } from '../caps/arithmetic';
import golden from './golden.json';
import { HOLES, type Hole } from './holes';
import {
  CAP,
  DEFAULTS,
  canRest,
  simulate,
  teeFor,
  type Caps,
  type Point,
  type Shot,
} from './physics';

/** A hole with nothing on it, far from where these tests shoot. */
const empty: Hole = {
  tee: { x: 300, y: 900 },
  cup: { x: 60, y: 60 },
  walls: [],
  sand: [],
  water: [],
};
const shoot = (dx: number, dy: number): Shot => ({ seat: 0, dx, dy });
/** One cap alone, seat 0's. */
const alone = (hole: Hole, from: Point, dx: number, dy: number) =>
  simulate({ ...empty, ...hole }, [from, null], shoot(dx, dy));

describe('Cap Golf physics', () => {
  it('only uses reproducible arithmetic (ADR 0022)', () => {
    const sources = import.meta.glob('../**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    const { files, problems } = inexactArithmetic('./physics.ts', sources);
    expect(files).toContain('../discs/index.ts');
    expect(problems).toEqual([]);
    expect(inexactArithmetic('./holes.ts', sources).problems).toEqual([]);
  });

  it('matches the recorded shots', () => {
    expect(golden.length).toBeGreaterThan(30);
    expect(new Set(golden.map((g) => g.hole))).toEqual(new Set([0, 1, 2]));
    for (const into of ['hole', 'water'])
      expect(golden.some((g) => g.drops.some((drop) => drop.into === into))).toBe(true);
    for (const { hole, before, shot, ...result } of golden)
      expect(simulate(HOLES[hole]!, before as unknown as Caps, shot as Shot)).toEqual(result);
  });

  it('slides half a full shot as far as Cap Sumo’s strongest: the same speed and friction', () => {
    const { end, drops } = alone(empty, { x: 100, y: 500 }, 500, 0);
    expect(drops).toEqual([]);
    expect(end[0]).toEqual({ x: 426, y: 500 });
  });

  it('gives the replay one frame per step, the last one as saved', () => {
    const { hole, before, shot } = golden[0]!;
    const frames: Caps[] = [];
    const { end, steps } = simulate(
      HOLES[hole]!,
      before as unknown as Caps,
      shot as Shot,
      DEFAULTS,
      (f) => frames.push(f),
    );
    expect(frames).toHaveLength(steps);
    expect(frames.at(-1)).toEqual(end);
  });

  it('hits from both seats alike', () => {
    const a = { x: 300, y: 700 },
      b = { x: 310, y: 550 };
    const one = simulate(empty, [a, b], { seat: 0, dx: 0, dy: -900 });
    const two = simulate(empty, [b, a], { seat: 1, dx: 0, dy: -900 });
    expect(one.end[1]).not.toEqual(b);
    expect(two.end).toEqual([one.end[1], one.end[0]]);
  });
});

describe('the hole', () => {
  const cup = { x: 300, y: 300 };
  const hole = { ...empty, cup };
  it('takes a cap that gets there slowly, and lets a fast one go past', () => {
    expect(alone(hole, { x: 300, y: 500 }, 0, -500)).toMatchObject({
      end: [null, null],
      drops: [{ seat: 0, into: 'hole' }],
    });
    const fast = alone(hole, { x: 300, y: 500 }, 0, -1000);
    expect(fast.drops).toEqual([]);
    expect(fast.end[0]!.y).toBeLessThan(cup.y);
  });
  it('takes a cap as near as its radius and slower than its limit, and no more', () => {
    // A tuning with neither friction nor brake, for exact numbers: the shot moves 1 unit a step.
    const still = { ...DEFAULTS, speed: 1000, friction: 1, catchSpeed: 32 };
    const drops = (x: number, dy: number, tuning = still) =>
      simulate(hole, [{ x, y: 300 + dy }, null], shoot(0, -dy), tuning).drops.length;
    expect(drops(338, 32, { ...still, catchSpeed: 32.01 })).toBe(1);
    expect(drops(339, 32, { ...still, catchSpeed: 32.01 })).toBe(0);
    expect(drops(338, 32)).toBe(0);
  });
  it('takes the other cap if a hit sends it in', () => {
    const { end, drops } = simulate(
      hole,
      [
        { x: 300, y: 470 },
        { x: 300, y: 380 },
      ],
      shoot(0, -500),
    );
    expect(drops[0]).toMatchObject({ seat: 1, into: 'hole' });
    expect(end[1]).toBeNull();
  });
});

describe('walls', () => {
  const across = { from: { x: 200, y: 500 }, to: { x: 400, y: 500 } };
  const slope = { from: { x: 200, y: 400 }, to: { x: 400, y: 600 } };
  it.each([
    ['below', 600, -1],
    ['above', 400, 1],
  ])('send back a cap from %s', (_, y, way) => {
    const { end } = alone({ ...empty, walls: [across] }, { x: 300, y }, 0, way * 900);
    expect(end[0]!.x).toBe(300);
    expect((end[0]!.y - 500) * way).toBeLessThan(-(CAP + 8));
  });
  it('turn a cap aside at an angle and at their ends', () => {
    // Coming up from below at 45°, it leaves to the left.
    const angled = alone({ ...empty, walls: [slope] }, { x: 300, y: 700 }, 0, -900).end[0]!;
    expect(angled.x).toBeLessThan(280);
    expect(angled.y).toBeGreaterThan(angled.x + 200);
    const end = alone({ ...empty, walls: [across] }, { x: 420, y: 700 }, 0, -900).end[0]!;
    expect(end.x).toBeGreaterThan(420);
  });
  it('let a cap by that doesn’t reach them', () => {
    const { end } = alone({ ...empty, walls: [across] }, { x: 440, y: 700 }, 0, -900);
    expect(end[0]!.x).toBe(440);
    expect(end[0]!.y).toBeLessThan(400);
  });
  it('push out a cap whose centre is exactly on the line', () => {
    const { end } = alone({ ...empty, walls: [across] }, { x: 300, y: 500 }, 32, 0);
    expect(Math.abs(end[0]!.y - 500)).toBeGreaterThanOrEqual(CAP + 8);
  });
  it('let nothing through at full power', () => {
    // From the U-turn's tee, straight at its long wall.
    const frames: Caps[] = [];
    simulate(HOLES[1]!, [null, null], shoot(1000, 0), DEFAULTS, (f) => frames.push(f));
    const xs = frames.map(([cap]) => cap!.x);
    expect(Math.max(...xs)).toBeGreaterThan(170);
    expect(Math.max(...xs)).toBeLessThanOrEqual(230 - CAP - 8 + 1e-6);
  });
});

describe('sand and water', () => {
  const band = { left: 0, top: 400, right: 600, bottom: 600 };
  const from = { x: 300, y: 700 };
  it('slows a cap down on sand', () => {
    const grass = alone(empty, from, 0, -700).end[0]!,
      sand = alone({ ...empty, sand: [band] }, from, 0, -700).end[0]!;
    expect(sand.y).toBeGreaterThan(grass.y + 100);
  });
  it('takes a cap back from the water, however fast it goes', () => {
    const { end, drops } = alone({ ...empty, water: [band] }, from, 0, -1000);
    expect(end[0]).toEqual(from);
    expect(drops).toEqual([{ seat: 0, into: 'water', step: expect.any(Number) }]);
  });
  it('takes it off the board if it was its first shot', () => {
    const { end } = simulate({ ...empty, water: [band] }, [null, null], shoot(0, -1000));
    expect(end).toEqual([null, null]);
  });
  it('takes back the other cap too, if it was pushed in', () => {
    const rival = { x: 300, y: 625 };
    const { end, drops } = simulate({ ...empty, water: [band] }, [from, rival], shoot(0, -400));
    expect(drops.map((d) => d.seat)).toContain(1);
    expect(end[1]!.x).toBe(300);
    expect(end[1]!.y).toBeGreaterThan(600);
  });
  it('makes room if the other cap stopped where one comes back', () => {
    // The rival is pushed in, and the shooter rolls on into the place it left.
    const rival = { x: 300, y: 625 };
    const hole = { ...empty, water: [band] };
    const frames: Caps[] = [];
    const { end, drops } = simulate(hole, [from, rival], shoot(0, -400), DEFAULTS, (f) =>
      frames.push(f),
    );
    expect(drops.map((d) => d.seat)).toEqual([1]);
    expect(frames.at(-2)![0]!.y - rival.y).toBeLessThan(2 * CAP - 1);
    const [a, b] = end;
    expect((a!.x - b!.x) ** 2 + (a!.y - b!.y) ** 2).toBeGreaterThanOrEqual((2 * CAP) ** 2);
    expect(canRest(a!, hole) && canRest(b!, hole)).toBe(true);
  });
});

describe('the holes', () => {
  it.each(HOLES.map((hole, i) => [i + 1, hole] as const))(
    'hole %i has room on the tee and a way to the hole',
    (_, hole) => {
      const { tee, cup } = hole;
      for (const dx of [-60, -30, 0, 30, 60]) {
        const rival = { x: tee.x + dx, y: tee.y };
        const p = teeFor(hole, rival);
        expect(canRest(p, hole)).toBe(true);
        expect((p.x - rival.x) ** 2).toBeGreaterThanOrEqual((2 * CAP) ** 2);
      }
      for (const dx of [-72, 72]) expect(canRest({ x: tee.x + dx, y: tee.y }, hole)).toBe(true);
      expect(teeFor(hole, null)).toEqual(tee);
      // Every place a cap can slide to from the tee, in steps of 10.
      const seen = new Set<string>();
      const queue = [tee];
      let arrives = false;
      for (const p of queue) {
        if ((p.x - cup.x) ** 2 + (p.y - cup.y) ** 2 <= 60 ** 2) arrives = true;
        for (const [x, y] of [
          [p.x + 10, p.y],
          [p.x - 10, p.y],
          [p.x, p.y + 10],
          [p.x, p.y - 10],
        ] as const) {
          if (seen.has(`${x},${y}`) || !canRest({ x, y }, hole)) continue;
          seen.add(`${x},${y}`);
          queue.push({ x, y });
        }
      }
      expect(arrives).toBe(true);
    },
  );
});
