import { describe, expect, it } from 'vitest';
import {
  bestSkew,
  formatTimeControl,
  lobbyKind,
  remainingMs,
  runningSeatAfter,
  skewSample,
  TIME_CONTROLS,
  timeControlFor,
  timeoutRuleFor,
  type ClockSnapshot,
} from './clock';
import { capGolf } from './cap-golf/index';
import { capSumo } from './cap-sumo/index';
import { caps } from './caps/index';
import { chess } from './chess/index';
import { LINES_OF_BOX } from './dots-and-boxes/engine';
import { dotsAndBoxes } from './dots-and-boxes/index';
import type { Seat } from './engine';
import { fiveInARow } from './five-in-a-row/index';
import { fleet, randomFleet, type State as FleetState } from './fleet/index';
import { fourInARow } from './four-in-a-row/index';
import { rockPaperScissors } from './rock-paper-scissors/index';
import { ticTacToe } from './tic-tac-toe/index';
import { wallRace, walls } from './walls/index';

/** A deterministic random source (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

describe('time controls', () => {
  it('has a preset for every Mini App game but Cap Sumo and Cap Golf, and none for the games played in the chat', () => {
    for (const engine of [
      fourInARow,
      fiveInARow,
      dotsAndBoxes,
      walls,
      wallRace,
      fleet,
      caps,
      chess,
    ]) {
      expect(timeControlFor(engine.type), engine.type).toBeDefined();
    }
    // Cap Sumo and Cap Golf are casual only for now.
    for (const engine of [ticTacToe, rockPaperScissors, capSumo, capGolf]) {
      expect(timeControlFor(engine.type), engine.type).toBeUndefined();
    }
    expect(timeControlFor('toString')).toBeUndefined();
    expect(Object.keys(TIME_CONTROLS)).toHaveLength(8);
  });

  it('writes them as minutes+seconds', () => {
    expect(formatTimeControl({ baseMs: 300_000, incrementMs: 3_000 })).toBe('5+3');
    expect(
      TIME_CONTROLS['four-in-a-row'] && formatTimeControl(TIME_CONTROLS['four-in-a-row']),
    ).toBe('3+2');
    expect(TIME_CONTROLS.caps && formatTimeControl(TIME_CONTROLS.caps)).toBe('3+2');
    expect(TIME_CONTROLS.chess && formatTimeControl(TIME_CONTROLS.chess)).toBe('5+3');
  });
});

describe('timeoutRuleFor', () => {
  const plain = { baseMs: 120_000, incrementMs: 3_000 };
  const bonus = { ...plain, timeoutBonusMs: 30_000 };

  it('needs both the preset and the engine (ADR 0024)', () => {
    expect(timeoutRuleFor(caps, bonus)).toBe(true);
    expect(timeoutRuleFor(caps, plain)).toBe(false);
    expect(timeoutRuleFor(caps, null)).toBe(false);
    expect(timeoutRuleFor(walls, bonus)).toBe(false);
  });

  it('is only Cap Football, so every other game still loses on time', () => {
    const engines = [
      fourInARow,
      dotsAndBoxes,
      walls,
      wallRace,
      fleet,
      ticTacToe,
      rockPaperScissors,
    ];
    for (const engine of engines) {
      expect('timeout' in engine, engine.type).toBe(false);
      expect('clockDelayMs' in engine, engine.type).toBe(false);
    }
    expect(caps.timeout).toBeDefined();
    expect(caps.clockDelayMs).toBeDefined();
  });

  it("is in Cap Football's preset, with 30 s, and only in presets of engines that have it", () => {
    expect(TIME_CONTROLS.caps?.timeoutBonusMs).toBe(30_000);
    expect(timeoutRuleFor(caps, timeControlFor(caps.type))).toBe(true);
    // Chess ends the game with no time added (ADR 0026): 0 is still the rule.
    expect(TIME_CONTROLS.chess?.timeoutBonusMs).toBe(0);
    expect(timeoutRuleFor(chess, timeControlFor(chess.type))).toBe(true);
    // A bonus on an engine without `timeout` would make the database wait for a server that
    // can't apply it (ADR 0024).
    const engines = new Map(
      [fourInARow, fiveInARow, dotsAndBoxes, walls, wallRace, fleet, caps, chess].map((e) => [
        e.type,
        e,
      ]),
    );
    for (const [type, preset] of Object.entries(TIME_CONTROLS)) {
      if (preset.timeoutBonusMs === undefined) continue;
      expect(engines.get(type) && 'timeout' in engines.get(type)!, type).toBe(true);
    }
  });
});

describe('runningSeatAfter', () => {
  it('runs the clock of the seat to move', () => {
    const state = fourInARow.applyMove(fourInARow.initialState(0), 0, 3);
    if (!state.ok) throw new Error(state.reason);
    expect(runningSeatAfter(fourInARow, state.state)).toBe(1);
  });

  it('keeps running the clock of the player who closed a box (extra turn)', () => {
    let state = dotsAndBoxes.initialState(0);
    let last: Seat = 0;
    for (const line of LINES_OF_BOX[0] ?? []) {
      last = state.turn;
      const result = dotsAndBoxes.applyMove(state, state.turn, line);
      if (!result.ok) throw new Error(result.reason);
      state = result.state;
    }
    expect(state.turn).toBe(last);
    expect(runningSeatAfter(dotsAndBoxes, state)).toBe(last);
  });

  it("follows Sink the Fleet's setup: no clock, then the seat still placing, then the shooter", () => {
    const rng = seeded(7);
    let state: FleetState = fleet.initialState(0);
    expect(runningSeatAfter(fleet, state)).toBeNull();

    const one = fleet.applyMove(state, 1, { fleet: randomFleet(rng) });
    if (!one.ok) throw new Error(one.reason);
    state = one.state;
    expect(runningSeatAfter(fleet, state)).toBe(0);

    const both = fleet.applyMove(state, 0, { fleet: randomFleet(rng) });
    if (!both.ok) throw new Error(both.reason);
    expect(runningSeatAfter(fleet, both.state)).toBe(0);
  });

  it('runs no clock once the game is over', () => {
    let state = fourInARow.initialState(0);
    for (const column of [0, 1, 0, 1, 0, 1, 0]) {
      const result = fourInARow.applyMove(state, state.turn, column);
      if (!result.ok) throw new Error(result.reason);
      state = result.state;
    }
    expect(fourInARow.outcome(state)).toMatchObject({ winner: 0 });
    expect(runningSeatAfter(fourInARow, state)).toBeNull();
  });
});

describe('lobbyKind', () => {
  it('is the setup in Sink the Fleet, whose fleets are placed at once, and Ready elsewhere', () => {
    expect(lobbyKind(fleet)).toBe('setup');
    // One call each: an array of engines with different states is no single engine type.
    expect([
      lobbyKind(fourInARow),
      lobbyKind(dotsAndBoxes),
      lobbyKind(walls),
      lobbyKind(wallRace),
    ]).toEqual(['ready', 'ready', 'ready', 'ready']);
  });
});

describe('remainingMs', () => {
  const since = 1_000_000;
  const clock = (runningSeat: Seat | null, start = since): ClockSnapshot => ({
    timeControl: { baseMs: 300_000, incrementMs: 3_000 },
    ms: [120_000, 90_000],
    runningSeat,
    since: runningSeat === null ? null : start,
    pause: null,
    lobby: null,
    endReason: null,
  });

  it('shows the full time during the start countdown', () => {
    expect(remainingMs(clock(0, since + 3_000), 0, since, 0)).toBe(120_000);
  });

  it('counts down the running clock only', () => {
    expect(remainingMs(clock(0), 0, since + 10_000, 0)).toBe(110_000);
    expect(remainingMs(clock(0), 1, since + 10_000, 0)).toBe(90_000);
    expect(remainingMs(clock(null), 0, since + 10_000, 0)).toBe(120_000);
  });

  it('stops at zero', () => {
    expect(remainingMs(clock(1), 1, since + 100_000, 0)).toBe(0);
  });

  it("reads the time on the server's clock", () => {
    // The client's clock is 5 s behind the server's.
    expect(remainingMs(clock(0), 0, since + 5_000, 5_000)).toBe(110_000);
  });
});

describe('skew', () => {
  it('takes the server time as the middle of the round trip', () => {
    expect(skewSample(10_150, 10_000, 10_200)).toEqual({ offsetMs: 50, roundTripMs: 200 });
    expect(skewSample(9_000, 10_000, 10_100)).toEqual({ offsetMs: -1_050, roundTripMs: 100 });
  });

  it('keeps the sample with the shortest round trip, or none', () => {
    expect(bestSkew([])).toBe(0);
    expect(
      bestSkew([
        { offsetMs: 400, roundTripMs: 900 },
        { offsetMs: 120, roundTripMs: 80 },
        { offsetMs: 300, roundTripMs: 250 },
      ]),
    ).toBe(120);
  });
});
