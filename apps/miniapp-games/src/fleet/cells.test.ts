import type { FleetView } from '@xesmona/games/fleet';
import { describe, expect, it } from 'vitest';
import { cellStates, lastShotAt, moveShip, newShots, shipsLeft } from './cells';

const FOUR = { cell: 0, length: 4, vertical: false };
const TWO = { cell: 7, length: 2, vertical: true };

/** Ada (seat 0) sank Ben's 2-ship at H1–H2 and missed at A8; Ben hit Ada's 4-ship at A1. */
const view: FleetView = {
  turn: 0,
  starting: 0,
  ready: [true, true],
  fleets: [[FOUR], [TWO]],
  shots: [
    [
      { cell: 56, result: 'miss' },
      { cell: 7, result: 'hit' },
      { cell: 15, result: 'sunk' },
    ],
    [{ cell: 0, result: 'hit' }],
  ],
};

describe('cellStates', () => {
  it('shows my ships and the hits on them', () => {
    const mine = cellStates(view, 0);
    expect(mine.slice(0, 5)).toEqual(['hit', 'ship', 'ship', 'ship', 'empty']);
  });

  it('shows misses, sunk ships and the water around them on the opponent’s grid', () => {
    const theirs = cellStates(view, 1);
    expect(theirs[56]).toBe('miss');
    expect([theirs[7], theirs[15]]).toEqual(['sunk', 'sunk']);
    expect([theirs[6], theirs[14], theirs[22], theirs[23]]).toEqual([
      'water',
      'water',
      'water',
      'water',
    ]);
    expect(theirs[0]).toBe('empty');
  });
});

describe('helpers', () => {
  it('finds the shots that arrived since the previous view', () => {
    const before: FleetView = { ...view, shots: [view.shots[0].slice(0, 1), []] };
    expect(newShots(before, view, 1)).toEqual([7, 15]);
    expect(newShots(before, view, 0)).toEqual([0]);
    expect(newShots(view, before, 1)).toEqual([]);
  });

  it('finds the last shot at each grid', () => {
    expect(lastShotAt(view, 1)).toBe(15);
    expect(lastShotAt(view, 0)).toBe(0);
  });

  it('lists the ships left, longest first', () => {
    expect(shipsLeft(view, 1)).toEqual([
      { length: 4, sunk: false },
      { length: 3, sunk: false },
      { length: 3, sunk: false },
      { length: 2, sunk: true },
    ]);
  });

  it('moves a ship by the cell it was grabbed at, and off the grid when it leaves it', () => {
    expect(moveShip(FOUR, 1, 10)).toEqual({ ...FOUR, cell: 9 });
    expect(moveShip(FOUR, 2, 8).cell).toBe(-1);
    expect(moveShip(TWO, 1, 15)).toEqual(TWO);
  });
});
