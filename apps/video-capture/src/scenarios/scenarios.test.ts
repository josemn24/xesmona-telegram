// The planned moves still do what each clip shows, so a change to a game's rules or physics fails
// here instead of in a recording.
import type { GameEngine } from '@xesmona/games';
import { applyMove as shoot, roundedShot, MAX_SHOT, simulate } from '@xesmona/games/caps';
import { applyMove, type State } from '@xesmona/games/four-in-a-row';
import { dotsAndBoxes, score } from '@xesmona/games/dots-and-boxes';
import { fleet, shotResult } from '@xesmona/games/fleet';
import {
  WALL_RACE_VARIANT,
  WALLS_VARIANT,
  type Move,
  type WallsVariant,
} from '@xesmona/games/walls';
import { describe, expect, it } from 'vitest';
import { clocksClip } from './clocks';
import { dotsAndBoxesClip, LINES, position as dots } from './dots-and-boxes';
import { readyLobbyClip } from './ready-lobby';
import { fleetClip, position as sea, SHOTS } from './fleet';
import { JUMP, position as race, SIDESTEP, WALL as RACE_WALL, wallRaceClip } from './wall-race';
import { opponentDistance, position as track, reply, WALL, wallsClip } from './walls';
import { capFootballClip, position as pitch, PULL, SHOOTER } from './cap-football';
import { BLOCK, fourInARowClip, position as board, THREAT, WIN } from './four-in-a-row';

describe('Four in a row', () => {
  it('wins on one side after the opponent blocks the other', () => {
    let state: State = board();
    for (const column of [THREAT, BLOCK, WIN]) {
      expect(fourInARowClip.reached(state)).toBe(false);
      const next = applyMove(state, state.turn, column);
      if (!next.ok) throw new Error(next.reason);
      state = next.state;
    }
    expect(fourInARowClip.reached(state)).toBe(true);
  });
});

describe('The clocks', () => {
  it('leaves the opponent to move, and ends only when their time runs out', () => {
    const next = applyMove(board(), 0, THREAT);
    if (!next.ok) throw new Error(next.reason);
    expect(clocksClip.reached(next.state)).toBe(false);
    expect(clocksClip.reached(next.state, true)).toBe(true);
  });
});

describe('The ready lobby', () => {
  it('starts with an empty board and ends once the clocks are set', () => {
    const { state, clocks, lobby } = readyLobbyClip.match;
    expect(lobby).toBe(true);
    expect(clocks).toEqual([120_000, 120_000]);
    expect(readyLobbyClip.reached(state, false, false)).toBe(false);
    expect(readyLobbyClip.reached(state, false, true)).toBe(true);
  });
});

describe('Cap Football', () => {
  const length = Math.hypot(PULL.x, PULL.y);
  const shot = roundedShot(
    SHOOTER,
    (-PULL.x / length) * MAX_SHOT,
    (-PULL.y / length) * MAX_SHOT,
    MAX_SHOT,
  );

  it('scores with the planned pull', () => {
    const next = shoot(pitch, 0, shot);
    expect(next.ok && capFootballClip.reached(next.state)).toBe(true);
  });

  it('lasts about a second, which the clip is timed for', () => {
    const { steps } = simulate(pitch, { ...shot, seat: 0 });
    expect(steps / 120).toBeCloseTo(1, 0);
  });
});

/** Plays the moves in turn and returns the last state. */
function playAll<State extends { turn: 0 | 1 }, Move>(
  engine: GameEngine<State, Move, string>,
  start: State,
  moves: readonly Move[],
): State {
  return moves.reduce((state, move) => {
    const next = engine.applyMove(state, state.turn, move);
    if (!next.ok) throw new Error(next.reason);
    return next.state;
  }, start);
}

/** The prepared walls could all have been placed: none overlaps or closes the way. */
function expectLegalWalls({ rules, board }: WallsVariant, { walls, wallsLeft }: typeof track) {
  let state = rules.initialState(0);
  for (const orientation of ['h', 'v'] as const) {
    for (const at of walls[orientation]) {
      expect(rules.wallError(state, state.turn, orientation, at)).toBeNull();
      const next = rules.applyMove(state, state.turn, { kind: 'wall', orientation, at });
      if (next.ok) state = next.state;
    }
  }
  expect(walls.h.length + walls.v.length + wallsLeft[0] + wallsLeft[1]).toBe(
    2 * board.wallsPerPlayer,
  );
}

describe('Walls', () => {
  it('starts from a legal position', () => expectLegalWalls(WALLS_VARIANT, track));

  it('sends the opponent from 3 steps away to 16', () => {
    expect(opponentDistance(track)).toBe(3);
    const walled = playAll(WALLS_VARIANT.engine, track, [WALL]);
    expect(opponentDistance(walled)).toBe(16);
    expect(wallsClip.reached(playAll(WALLS_VARIANT.engine, walled, [reply(walled)]))).toBe(true);
  });
});

describe('Wall Race', () => {
  it('starts from a legal position', () => expectLegalWalls(WALL_RACE_VARIANT, race));

  it('stops the opponent and wins by jumping over them', () => {
    const { board, engine } = WALL_RACE_VARIANT;
    const walled = playAll<typeof race, Move>(engine, race, [RACE_WALL]);
    // Stepping into the way is the opponent's shortest path, not a gift.
    expect(board.shortestPath(board.blockedMask(walled.walls), walled.pawns[1], 0)?.[1]).toBe(
      SIDESTEP.kind === 'pawn' && SIDESTEP.to,
    );
    expect(wallRaceClip.reached(playAll<typeof race, Move>(engine, walled, [SIDESTEP, JUMP]))).toBe(
      true,
    );
  });
});

describe('Dots and boxes', () => {
  it('turns 2–5 into 7–5 without losing the turn', () => {
    expect(score(dots())).toEqual([2, 5]);
    expect(dots().turn).toBe(0);
    const end = playAll(dotsAndBoxes, dots(), LINES);
    expect(score(end)).toEqual([7, 5]);
    expect(dotsAndBoxesClip.reached(end)).toBe(true);
  });
});

describe('Sink the Fleet', () => {
  it('sinks the longest ship in three shots', () => {
    const start = sea();
    expect(start.turn).toBe(0);
    const end = playAll(
      fleet,
      start,
      SHOTS.map((shot) => ({ shot })),
    );
    expect(shotResult(end, 0, SHOTS[2]!)).toBe('sunk');
    expect(fleetClip.reached(end)).toBe(true);
  });
});
