import { describe, expect, it } from 'vitest';
import { inexactArithmetic } from '../caps/arithmetic';
import golden from './golden.json';
import { DEFAULTS, radiusAt, simulate, type Caps, type Point, type Shot } from './physics';

/** Seat 0's caps, then seat 1's; the ones left out are out. */
const board = (mine: Point[], theirs: Point[]): Caps => [
  ...Array.from({ length: 4 }, (_, i) => mine[i] ?? null),
  ...Array.from({ length: 4 }, (_, i) => theirs[i] ?? null),
];
const shoot = (dx: number, dy: number, cap = 0): Shot => ({ seat: 0, cap, dx, dy });

describe('Cap Sumo physics', () => {
  it('only uses reproducible arithmetic (ADR 0022)', () => {
    const sources = import.meta.glob('../**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    const { files, problems } = inexactArithmetic('./physics.ts', sources);
    expect(files).toContain('../discs/index.ts');
    expect(problems).toEqual([]);
  });

  it('matches the recorded shots', () => {
    expect(golden.length).toBeGreaterThan(30);
    expect(golden.some((g) => g.falls.length > 1)).toBe(true);
    for (const { before, shot, radius, ...result } of golden)
      expect(simulate(before, shot as Shot, radius)).toEqual(result);
  });

  it('slides a full shot just over half the platform, and stops', () => {
    const { end, falls } = simulate(board([{ x: 100, y: 300 }], []), shoot(1000, 0), 300);
    expect(falls).toEqual([]);
    expect(end[0]).toEqual({ x: 426, y: 300 });
  });

  it('keeps a cap whose centre is on the edge, and drops it once past', () => {
    const still = { x: 300, y: 300 };
    const at = (x: number) => simulate(board([still, { x, y: 300 }], []), shoot(0, 40), 260).end[1];
    expect(at(560)).toEqual({ x: 560, y: 300 });
    expect(at(561)).toBeNull();
  });

  it('drops a cap that crosses the edge, even one that a hit would have sent back', () => {
    // The rival's cap is off the platform's far side: nothing there can stop the fall.
    const out = simulate(board([{ x: 500, y: 300 }], [{ x: 300, y: 500 }]), shoot(1000, 0), 300);
    expect(out.end[0]).toBeNull();
    expect(out.end[4]).toEqual({ x: 300, y: 500 });
    expect(out.falls).toEqual([{ index: 0, step: expect.any(Number) }]);
    expect(out.falls[0]!.step).toBeLessThan(out.steps + 1);
  });

  it('takes no notice of a cap that has fallen', () => {
    // The first hit pushes a cap off; the shooter follows it past the place where it left.
    const rival = { x: 570, y: 300 };
    const caps = board([{ x: 480, y: 300 }], [rival]);
    const frames: Caps[] = [];
    const { end, falls } = simulate(caps, shoot(1000, 0), 300, DEFAULTS, (f) => frames.push(f));
    expect(falls.map((f) => f.index)).toEqual([4]);
    expect(end[4]).toBeNull();
    const step = falls[0]!.step;
    expect(frames[step - 2]![4]).not.toBeNull();
    for (const frame of frames.slice(step - 1)) expect(frame[4]).toBeNull();
    // From there the shooter only slows down, in a straight line.
    const xs = frames.slice(step - 1, -1).map((f) => f[0]!.x);
    const moves = xs.slice(1).map((x, i) => x - xs[i]!);
    expect(moves.length).toBeGreaterThan(5);
    for (const [i, d] of moves.slice(1).entries()) expect(d).toBeLessThan(moves[i]!);
  });

  it('lets a cap hit another only if it touches it before it leaves, even within one step', () => {
    // The shooter starts 1 unit from the edge and crosses it halfway through the first step.
    const shot = shoot(300, 950);
    const play = (rival: Point) =>
      simulate(
        board(
          [
            { x: 399, y: 300 },
            { x: 300, y: 300 },
          ],
          [rival],
        ),
        shot,
        100,
      );
    // They would touch at the end of the step: too late.
    const late = play({ x: 366, y: 360 });
    expect(late.falls).toEqual([{ index: 0, step: 1 }]);
    expect(late.end[4]).toEqual({ x: 366, y: 360 });
    // Closer, they touch before the shooter leaves.
    const early = play({ x: 366, y: 355 });
    expect(early.falls[0]).toEqual({ index: 0, step: 1 });
    expect(early.end[4]).not.toEqual({ x: 366, y: 355 });
  });

  it('hits from both seats alike', () => {
    const a = simulate(board([{ x: 300, y: 400 }], [{ x: 290, y: 250 }]), shoot(0, -900), 300);
    const b = simulate(
      board([{ x: 310, y: 350 }], [{ x: 300, y: 200 }]),
      { seat: 1, cap: 0, dx: 0, dy: 900 },
      300,
    );
    const turned = (p: Point | null | undefined) => p && { x: 600 - p.x, y: 600 - p.y };
    expect(a.steps).toBe(b.steps);
    expect(b.end[4]).toEqual(turned(a.end[0]));
    expect(b.end[0]).toEqual(turned(a.end[4]));
  });

  it('gives the replay one frame per step, the last one as saved', () => {
    const { before, shot, radius } = golden[0]!;
    const frames: Caps[] = [];
    const { end, steps } = simulate(before, shot as Shot, radius, DEFAULTS, (f) => frames.push(f));
    expect(frames).toHaveLength(steps);
    expect(frames.at(-1)).toEqual(end);
  });

  it('shrinks after shots 6, 12, 18, 24 and 30, and no more', () => {
    const radii = Array.from({ length: 41 }, (_, shots) => radiusAt(shots));
    expect(radii.slice(0, 7)).toEqual([300, 300, 300, 300, 300, 300, 260]);
    expect([12, 18, 24, 30, 36, 40].map((n) => radii[n])).toEqual([220, 180, 140, 100, 100, 100]);
  });
});
