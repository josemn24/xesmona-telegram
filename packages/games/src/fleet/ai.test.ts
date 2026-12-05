import { describe, expect, it } from 'vitest';
import type { BotLevel } from '../engine';
import { chooseMove, knowledge, targets } from './ai';
import { around, outcome, shipCells, validFleet, type Ship, type State } from './engine';
import { randomFleet } from './random';
import { viewFor } from './view';

/** A deterministic random source (mulberry32). */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];

/** The bot (seat 0) has placed `mine`; it shoots at `theirs` with `shots` so far. */
const firing = (mine: Ship[], theirs: Ship[], shots: number[] = []): State => ({
  fleets: [mine, theirs],
  shots: [shots, []],
  starting: 0,
  turn: 0,
});

const shotOf = (state: State, level: BotLevel, seed = 1) => {
  const move = chooseMove(state, 0, level, seeded(seed));
  if (!('shot' in move)) throw new Error('expected a shot');
  return move.shot;
};

/** Shots the bot takes to sink `theirs`, alone at the grid. */
function playout(level: BotLevel, seed: number): number {
  const rng = seeded(seed);
  let state = firing(randomFleet(rng), randomFleet(rng));
  for (let n = 1; n <= 64; n++) {
    const shot = shotOf(state, level, seed * 100 + n);
    expect(state.shots[0]).not.toContain(shot);
    state = { ...state, shots: [[...state.shots[0], shot], []] };
    if (outcome(state)) return n;
  }
  throw new Error(`${level} didn't sink the fleet in 64 shots`);
}

describe('chooseMove', () => {
  it('places a valid random fleet during setup, at every level', () => {
    for (const level of LEVELS) {
      const move = chooseMove(
        { fleets: [null, null], shots: [[], []], starting: 0, turn: 1 },
        1,
        level,
        seeded(7),
      );
      expect('fleet' in move && validFleet(move.fleet)).toBe(true);
    }
  });

  const mine = randomFleet(seeded(11));
  const TWO = { cell: 7, length: 2, vertical: true }; // H1–H2
  const theirs: Ship[] = [
    { cell: 0, length: 4, vertical: false }, // A1–D1
    { cell: 32, length: 3, vertical: false }, // A5–C5
    { cell: 37, length: 3, vertical: true }, // F5–F7
    TWO,
  ];

  it('never shoots next to a sunk ship (Normal, Hard)', () => {
    const state = firing(mine, theirs, shipCells(TWO));
    const water = new Set(around(TWO));
    for (const level of ['normal', 'hard'] as const) {
      for (let seed = 0; seed < 50; seed++)
        expect(water.has(shotOf(state, level, seed))).toBe(false);
    }
  });

  it('shoots next to an open hit, and along a line of two hits (Normal, Hard)', () => {
    // A hit at B5: the next shot is A5, C5, B4 or B6.
    const one = firing(mine, theirs, [33]);
    for (const level of ['normal', 'hard'] as const) {
      expect([32, 34, 25, 41]).toContain(shotOf(one, level));
    }
    // Hits at F5 and F6: the next shot is F4 or F7.
    const line = firing(mine, theirs, [37, 45]);
    for (const level of ['normal', 'hard'] as const) {
      expect([29, 53]).toContain(shotOf(line, level));
    }
  });

  it('decides from its view only: the same view gives the same shot', () => {
    // Two different hidden fleets, both with a ship at B5 and none elsewhere it has shot.
    const other: Ship[] = [
      { cell: 33, length: 4, vertical: false }, // B5–E5
      { cell: 2, length: 3, vertical: false },
      { cell: 15, length: 3, vertical: true },
      { cell: 56, length: 2, vertical: false },
    ];
    const a = firing(mine, theirs, [33]);
    const b = firing(mine, other, [33]);
    expect(viewFor(a, 0)).toEqual(viewFor(b, 0));
    for (const level of LEVELS) {
      for (let seed = 0; seed < 20; seed++)
        expect(shotOf(a, level, seed)).toBe(shotOf(b, level, seed));
    }
  });

  it('knows the open hits, the blocked cells and the ships left', () => {
    const known = knowledge(viewFor(firing(mine, theirs, [...shipCells(TWO), 33, 63]), 0), 0);
    expect(known.openHits).toEqual([33]);
    expect(known.remaining).toEqual([4, 3, 3]);
    expect(known.blocked.has(63)).toBe(true);
    expect(known.blocked.has(6)).toBe(true);
    expect(targets(known).sort((x, y) => x - y)).toEqual([25, 32, 34, 41]);
  });
});

describe('playouts', () => {
  const GAMES = 150;
  const average = (level: BotLevel) => {
    let total = 0;
    for (let seed = 1; seed <= GAMES; seed++) total += playout(level, seed);
    return total / GAMES;
  };

  it('sinks a fleet within 64 shots at every level, and harder levels need fewer shots', () => {
    const easy = average('easy');
    const normal = average('normal');
    const hard = average('hard');
    expect(hard).toBeLessThan(normal);
    expect(normal).toBeLessThan(easy);
  }, 30_000);

  it('Hard sinks the fleet before Easy in most games', () => {
    let wins = 0;
    for (let seed = 1; seed <= 100; seed++)
      if (playout('hard', seed) < playout('easy', seed)) wins++;
    expect(wins).toBeGreaterThan(80);
  }, 30_000);
});
