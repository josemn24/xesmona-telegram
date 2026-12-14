import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, type Seat } from '../engine';
import { chooseMove } from './ai';
import {
  caps,
  FORMATION_IDS,
  applyMove,
  initialState,
  isPublic,
  viewFor,
  type CapsMove,
  type State,
} from './index';

const setupState = () => initialState(0, undefined, 777, true);
function play(state: State, seat: Seat, move: CapsMove) {
  const result = applyMove(state, seat, move);
  if (!result.ok) throw Error(result.reason);
  return result.state;
}
const viewers = [0, 1, null] as const;

describe('Cap Football views (ADR 0023)', () => {
  it('never shows a seat the opponent’s formation during setup', () => {
    const start = setupState();
    for (const viewer of viewers) {
      expect(viewFor(start, viewer)).toMatchObject({
        formations: [null, null],
        ready: [false, false],
      });
    }
    for (const formation of FORMATION_IDS) {
      const one = play(start, 0, { formation });
      expect(viewFor(one, 0)).toMatchObject({
        formations: [formation, null],
        ready: [true, false],
      });
      expect(viewFor(one, 1)).toMatchObject({ formations: [null, null], ready: [true, false] });
      expect(viewFor(one, null)).toMatchObject({ formations: [null, null], ready: [true, false] });
      expect(JSON.stringify(viewFor(one, 1))).not.toContain(formation);
      expect(JSON.stringify(viewFor(one, null))).not.toContain(formation);
    }
  });

  it('shows the state itself once both have chosen, for players and spectators', () => {
    const ready = play(play(setupState(), 1, { formation: 'diamond' }), 0, {
      formation: 'attacking',
    });
    for (const viewer of viewers) expect(viewFor(ready, viewer)).toEqual(ready);
    const shot = play(ready, 0, { cap: 4, dx: 0, dy: -400 });
    for (const viewer of viewers) expect(viewFor(shot, viewer)).toEqual(shot);
  });

  it('is public only after setup, on the state and on every view', () => {
    const start = setupState();
    const one = play(start, 1, { formation: 'balanced' });
    const ready = play(one, 0, { formation: 'defensive' });
    for (const s of [start, one]) {
      expect(isPublic(s)).toBe(false);
      for (const viewer of viewers) expect(isPublic(viewFor(s, viewer))).toBe(false);
    }
    expect(isPublic(ready)).toBe(true);
    for (const viewer of viewers) expect(isPublic(viewFor(ready, viewer))).toBe(true);
    expect(isPublic(caps.initialState(0))).toBe(true);
  });

  it('gives the bot the same view and choice whatever the human chose', () => {
    for (const level of BOT_LEVELS) {
      const views = FORMATION_IDS.map((formation) =>
        viewFor(play(setupState(), 0, { formation }), 1),
      );
      expect(new Set(views.map((v) => JSON.stringify(v))).size).toBe(1);
      const choices = FORMATION_IDS.map((formation) =>
        chooseMove(play(setupState(), 0, { formation }), 1, level, () => 0.3),
      );
      expect(new Set(choices.map((m) => JSON.stringify(m))).size).toBe(1);
    }
  });

  it('is wired into the engine object, and every round starts public until the switch', () => {
    expect(caps.viewFor).toBe(viewFor);
    expect(caps.isPublic).toBe(isPublic);
    // Rounds start without the setup until part 4 switches it on (ADR 0023).
    expect(caps.isPublic(caps.initialState(0))).toBe(true);
  });
});
