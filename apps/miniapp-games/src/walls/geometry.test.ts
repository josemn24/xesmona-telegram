import { WALL_RACE_BOARD, anchor, square } from '@xesmona/games/walls';
import { describe, expect, it } from 'vitest';
import { BOARD, CELL, anchorPoint, createGeometry, snap, squareCentre, wallLine } from './geometry';

describe('walls geometry', () => {
  it('centres squares', () => {
    expect(squareCentre(0)).toEqual({ x: 50, y: 50 });
    expect(squareCentre(80)).toEqual({ x: 850, y: 850 });
    expect(squareCentre(76)).toEqual({ x: 450, y: 850 });
    expect(squareCentre(4)).toEqual({ x: 450, y: 50 });
  });

  it('snaps every anchor from its own point and from up to almost half a square away', () => {
    const near = CELL / 2 - 1;
    for (let at = 0; at < 64; at++) {
      const { x, y } = anchorPoint(at);
      expect(snap({ x, y })).toBe(at);
      for (const [dx, dy] of [
        [near, 0],
        [-near, 0],
        [0, near],
        [0, -near],
        [near, -near],
      ] as const) {
        const row = Math.floor(at / 8);
        const column = at % 8;
        // Outside the anchors the point clamps back, so only check moves that stay inside.
        if ((column === 0 && dx < 0) || (column === 7 && dx > 0)) continue;
        if ((row === 0 && dy < 0) || (row === 7 && dy > 0)) continue;
        expect(snap({ x: x + dx, y: y + dy })).toBe(at);
      }
    }
  });

  it('clamps points near the edges to the outer anchors', () => {
    expect(snap({ x: 0, y: 0 })).toBe(anchor(0, 0));
    expect(snap({ x: BOARD, y: BOARD })).toBe(anchor(7, 7));
    expect(snap({ x: -40, y: BOARD + 40 })).toBe(anchor(7, 0));
    expect(snap({ x: 420, y: -10 })).toBe(anchor(0, 3));
  });

  it('cancels more than half a square off the board', () => {
    expect(snap({ x: -51, y: 300 })).toBeNull();
    expect(snap({ x: 300, y: BOARD + 51 })).toBeNull();
    expect(snap({ x: BOARD + 200, y: -200 })).toBeNull();
  });

  it('draws walls two squares long across their anchor', () => {
    const at = anchor(2, 3);
    expect(anchorPoint(at)).toEqual({ x: 400, y: 300 });
    expect(wallLine({ orientation: 'h', at })).toEqual({ x1: 300, y1: 300, x2: 500, y2: 300 });
    expect(wallLine({ orientation: 'v', at })).toEqual({ x1: 400, y1: 200, x2: 400, y2: 400 });
    // The squares either side of an anchor meet at its point.
    expect(squareCentre(square(2, 3)).x + CELL / 2).toBe(400);
  });
});

describe('wall race geometry', () => {
  const race = createGeometry(WALL_RACE_BOARD);

  it('is 9 squares wide and 13 tall', () => {
    expect([race.width, race.height]).toEqual([900, 1300]);
    expect(race.squareCentre(110)).toEqual({ x: 250, y: 1250 });
    expect(race.squareCentre(116)).toEqual({ x: 850, y: 1250 });
  });

  it('snaps to the anchors of the taller board', () => {
    expect(race.snap(race.anchorPoint(95))).toBe(95);
    expect(race.snap({ x: 0, y: 1300 })).toBe(WALL_RACE_BOARD.anchor(11, 0));
    expect(race.snap({ x: 900, y: 1300 })).toBe(95);
    expect(race.snap({ x: 450, y: 1351 })).toBeNull();
    expect(race.snap({ x: 420, y: 1340 })).toBe(WALL_RACE_BOARD.anchor(11, 3));
  });

  it('draws vertical walls in the bottom rows', () => {
    expect(race.wallLine({ orientation: 'v', at: 88 })).toEqual({
      x1: 100,
      y1: 1100,
      x2: 100,
      y2: 1300,
    });
  });
});
