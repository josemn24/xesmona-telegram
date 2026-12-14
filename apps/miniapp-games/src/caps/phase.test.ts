import { applyMove, initialState, viewFor, type CapsMove, type State } from '@xesmona/games/caps';
import type { Seat } from '@xesmona/games';
import { describe, expect, it } from 'vitest';
import { footerHint, kickoffHint, setupPhase, type CapsSnapshot } from './phase';

const PLAYERS = [
  { seat: 0, kind: 'human', displayName: 'Ada' },
  { seat: 1, kind: 'human', displayName: 'Ben' },
] as const;

/** `state` as `you` sees it, through the engine's own view. */
function seen(state: State, you: Seat | null, status: CapsSnapshot['status'] = 'playing') {
  return {
    id: 'caps-test',
    gameType: 'caps',
    round: 0,
    version: 0,
    mode: 'pvp',
    result: null,
    status,
    clock: null,
    botLevel: null,
    players: [...PLAYERS],
    you,
    winnerSeat: null,
    state: viewFor(state, you),
  } satisfies CapsSnapshot;
}

function play(state: State, seat: Seat, move: CapsMove) {
  const next = applyMove(state, seat, move);
  if (!next.ok) throw Error(next.reason);
  return next.state;
}

const setup = initialState(0, undefined, 777, true);
const benChose = play(setup, 1, { formation: 'diamond' });
const kickoff = play(benChose, 0, { formation: 'balanced' });

describe('setupPhase', () => {
  it('asks a player to choose until they have, then waits for the other', () => {
    expect(setupPhase(seen(setup, 0))).toBe('choose');
    expect(setupPhase(seen(setup, 1))).toBe('choose');
    expect(setupPhase(seen(benChose, 0))).toBe('choose');
    expect(setupPhase(seen(benChose, 1))).toBe('waiting');
  });

  it('shows spectators the setup without a choice', () => {
    expect(setupPhase(seen(setup, null))).toBe('watching');
    expect(setupPhase(seen(benChose, null))).toBe('watching');
  });

  it('is over once both formations are in, and for a round that is not being played', () => {
    expect(setupPhase(seen(kickoff, 0))).toBeNull();
    expect(setupPhase(seen(initialState(0), 0))).toBeNull();
    expect(setupPhase(seen(setup, 0, 'expired'))).toBeNull();
  });
});

describe('footerHint', () => {
  it('says nothing during the setup', () => {
    expect(footerHint(seen(setup, 0), null, false)).toBeNull();
    expect(footerHint(seen(benChose, 0), null, true)).toBeNull();
  });

  it("reveals the opponent's formation until the round's first shot", () => {
    // Ada kicks off: she also gets the power limit.
    expect(footerHint(seen(kickoff, 0), null, true)).toBe('vs Diamond · 47% max power');
    expect(footerHint(seen(kickoff, 1), null, false)).toBe('Ada plays Balanced');
    const shot = play(kickoff, 0, { cap: 3, dx: 300, dy: -350 });
    expect(footerHint(seen(shot, 1), null, true)).toBe('Pull back a cap and release');
    expect(footerHint(seen(shot, 0), null, false)).toBe('First to 2 goals');
  });

  it('shows the power limit at a kick-off after a goal, with no reveal', () => {
    const afterGoal = { ...initialState(0), shots: 3 };
    expect(footerHint(seen(afterGoal, 0), null, true)).toBe(kickoffHint);
    expect(footerHint(seen(afterGoal, 1), null, false)).toBe('First to 2 goals');
  });

  it('reveals nothing to spectators', () => {
    expect(footerHint(seen(kickoff, null), null, false)).toBe('First to 2 goals');
    expect(footerHint(seen(kickoff, 0), { winner: 0 }, true)).toBeNull();
  });
});
