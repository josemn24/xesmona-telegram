import { describe, expect, it } from 'vitest';
import { collide, distance2, settle, slow, speedOf, substeps, type Board, type Disc } from '.';

const disc = (x: number, y: number, vx = 0, vy = 0, mass = 1, radius = 32): Disc => ({
  x,
  y,
  vx,
  vy,
  radius,
  mass,
});
const momentum = (...discs: Disc[]) => [
  discs.reduce((sum, p) => sum + p.mass * p.vx, 0),
  discs.reduce((sum, p) => sum + p.mass * p.vy, 0),
];

describe('collide', () => {
  it('passes all the speed on in a head-on hit without losses', () => {
    const a = disc(0, 0, 10),
      b = disc(60, 0);
    expect(collide(a, b, 1)).toBe(true);
    expect([a.vx, b.vx]).toEqual([0, 10]);
    // Pushed apart by half the overlap each.
    expect([a.x, b.x]).toEqual([-2, 62]);
  });
  it('only changes the speed along the line of centres in a glancing hit', () => {
    // The centres are on a 3-4-5 triangle, 60 apart.
    const a = disc(0, 0, 10),
      b = disc(36, 48);
    expect(collide(a, b, 1)).toBe(true);
    expect(b.vx).toBeCloseTo(3.6);
    expect(b.vy).toBeCloseTo(4.8);
    expect(a.vx).toBeCloseTo(6.4);
    expect(a.vy).toBeCloseTo(-4.8);
  });
  it('keeps the momentum with different masses, and moves the lighter disc more', () => {
    const a = disc(0, 0, 10, 2),
      b = disc(45, 0, -3, 1, 0.6, 18);
    const [x, y] = momentum(a, b);
    expect(collide(a, b, 0.8)).toBe(true);
    expect(momentum(a, b)[0]).toBeCloseTo(x!);
    expect(momentum(a, b)[1]).toBeCloseTo(y!);
    expect(b.x - 45).toBeGreaterThan(-a.x);
    expect(b.vx - a.vx).toBeCloseTo(0.8 * 13);
  });
  it('separates discs that already move apart without another impulse', () => {
    const a = disc(0, 0, -5),
      b = disc(60, 0, 5);
    expect(collide(a, b, 1)).toBe(false);
    expect([a.vx, b.vx]).toEqual([-5, 5]);
    expect(b.x - a.x).toBe(64);
  });
  it('leaves discs that only touch alone', () => {
    const a = disc(0, 0, 10),
      b = disc(64, 0);
    expect(collide(a, b, 1)).toBe(false);
    expect([a, b]).toEqual([disc(0, 0, 10), disc(64, 0)]);
  });
  it('separates two discs on the same point', () => {
    const a = disc(100, 100),
      b = disc(100, 100);
    collide(a, b, 1);
    expect([a, b]).toEqual([disc(68, 100), disc(132, 100)]);
  });
});

describe('slow', () => {
  it('brings a disc to rest in finite time, in a straight line', () => {
    const p = disc(0, 0, 3, 4);
    let steps = 0;
    while (slow(p, 0.007, () => 0.045)) {
      expect(p.vy / p.vx).toBeCloseTo(4 / 3);
      expect(++steps).toBeLessThan(1000);
    }
    expect(speedOf(p)).toBe(0);
    expect(slow(p, 0.007, () => 0.045)).toBe(false);
  });
});

describe('substeps', () => {
  it('stops any disc from moving further than the reach, even the lightest after a hit', () => {
    expect(substeps([disc(0, 0)], 9)).toBe(1);
    expect(substeps([disc(0, 0, 21)], 9)).toBe(3);
    // The same energy moves a disc of a quarter of the mass twice as fast.
    expect(substeps([disc(0, 0, 21), disc(90, 0, 0, 0, 0.25)], 9)).toBe(5);
  });
});

describe('settle', () => {
  const centre = { x: 300, y: 300 };
  // A round board without walls, unlike Cap Football's pitch.
  const round = (radius: number): Board => ({
    place(p) {
      p.x = Math.round(p.x);
      p.y = Math.round(p.y);
    },
    allows: (p) => distance2(p, centre) <= radius * radius,
    reach: 2 * radius,
  });
  function check(discs: Disc[], board: Board) {
    for (const [i, a] of discs.entries()) {
      expect(Number.isInteger(a.x) && Number.isInteger(a.y)).toBe(true);
      expect(board.allows(a, a.radius)).toBe(true);
      for (const b of discs.slice(0, i))
        expect(distance2(a, b)).toBeGreaterThanOrEqual((a.radius + b.radius) ** 2);
    }
  }

  it('leaves discs that already rest in place alone', () => {
    const discs = [disc(300, 300), disc(364, 300)];
    settle(discs, round(250));
    expect(discs).toEqual([disc(300, 300), disc(364, 300)]);
  });
  it('keeps a disc on the edge on a round board', () => {
    const board = round(250);
    // On the edge, but rounding takes it off: 176.9 and 176.6 become 177 and 177.
    const discs = [disc(300 + 176.9, 300 + 176.6)];
    expect(board.allows(discs[0]!, 32)).toBe(true);
    settle(discs, board);
    check(discs, board);
    expect(distance2(discs[0]!, { x: 477, y: 477 })).toBeLessThanOrEqual(2);
  });
  it('separates a crowd on a round board, always in the same way', () => {
    const board = round(250);
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 200; n++) {
      const crowd = Array.from({ length: 8 }, () =>
        disc(300 + (next() - 0.5) * 200, 300 + (next() - 0.5) * 200),
      );
      const again = crowd.map((p) => ({ ...p }));
      settle(crowd, board);
      settle(again, board);
      check(crowd, board);
      expect(again).toEqual(crowd);
    }
  });
});
