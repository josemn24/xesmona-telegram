// Built on tic-tac-toe's state, like status.test.ts: the shared rules only read `turn`.
import type { Outcome } from '@xesmona/games';
import type { GameSnapshot } from '@xesmona/games/api';
import { ticTacToe, type State } from '@xesmona/games/tic-tac-toe';
import { describe, expect, it, vi } from 'vitest';
import { feedbackFor, type GameFeedback, type Seen } from './feedback';

const ADA = { seat: 0, kind: 'human', displayName: 'Ada' } as const;
const BOB = { seat: 1, kind: 'human', displayName: 'Bob' } as const;
const BOT = { seat: 1, kind: 'bot', displayName: 'Bot' } as const;

/** Ada (seat 0) is the viewer; `turn` says whose move it is. */
function seen(
  fields: Partial<GameSnapshot<State>> & { turn?: 0 | 1 } = {},
  outcome: Outcome = null,
): Seen<State> {
  const { turn = 0, ...rest } = fields;
  return {
    snapshot: {
      id: '3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d',
      gameType: ticTacToe.type,
      status: 'playing',
      mode: 'pvp',
      botLevel: null,
      version: 3,
      round: 0,
      state: ticTacToe.initialState(turn),
      result: null,
      winnerSeat: null,
      players: [ADA, BOB],
      you: 0,
      clock: null,
      ...rest,
    },
    outcome,
  };
}

const vsBot: Partial<GameSnapshot<State>> = {
  mode: 'vs_bot',
  botLevel: 'hard',
  players: [ADA, BOT],
};
const always = (strength: 'medium' | 'heavy'): GameFeedback<State> => ({ moment: () => strength });

describe('feedbackFor', () => {
  it('feels nothing when nothing changed', () => {
    const now = seen({ turn: 1 });
    expect(feedbackFor(now, now)).toBeNull();
    expect(feedbackFor(seen(), seen())).toBeNull();
  });

  it("buzzes the viewer's turn after the opponent's move", () => {
    expect(feedbackFor(seen({ turn: 1 }), seen({ turn: 0, version: 4 }))).toEqual({
      kind: 'yourTurn',
    });
    // Their own move gives the turn away: nothing.
    expect(feedbackFor(seen({ turn: 0 }), seen({ turn: 1, version: 4 }))).toBeNull();
  });

  it('has no "your turn" vs bot, where the reply comes with the move', () => {
    expect(feedbackFor(seen({ turn: 1, ...vsBot }), seen({ turn: 0, ...vsBot }))).toBeNull();
  });

  it('gives spectators nothing', () => {
    const before = seen({ turn: 1, you: null });
    expect(feedbackFor(before, seen({ turn: 0, you: null }))).toBeNull();
    expect(feedbackFor(before, seen({ you: null }, { winner: 0 }))).toBeNull();
  });

  it('reports the end of the game for the viewer', () => {
    const playing = seen({ turn: 1 });
    expect(feedbackFor(playing, seen({}, { winner: 0 }))).toEqual({
      kind: 'gameOver',
      result: 'won',
    });
    expect(feedbackFor(playing, seen({}, { winner: 1 }))).toEqual({
      kind: 'gameOver',
      result: 'lost',
    });
    expect(feedbackFor(playing, seen({}, 'draw'))).toEqual({ kind: 'gameOver', result: 'draw' });
    // Vs bot too.
    expect(feedbackFor(seen(vsBot), seen(vsBot, { winner: 1 }))).toEqual({
      kind: 'gameOver',
      result: 'lost',
    });
  });

  it('reports the end only once', () => {
    const over = seen({ status: 'finished' }, { winner: 0 });
    expect(feedbackFor(over, seen({ status: 'finished', version: 5 }, { winner: 0 }))).toBeNull();
  });

  it('asks the game for its moments between states of a round', () => {
    const moment = vi.fn(() => 'heavy' as const);
    const before = seen({ turn: 1 });
    const after = seen({ turn: 1, version: 4 });
    expect(feedbackFor(before, after, { moment })).toEqual({ kind: 'moment', strength: 'heavy' });
    expect(moment).toHaveBeenCalledWith(before.snapshot.state, after.snapshot.state);
    // The same state (a refresh at the same version): not asked.
    moment.mockClear();
    expect(feedbackFor(after, { ...after }, { moment })).toBeNull();
    expect(moment).not.toHaveBeenCalled();
  });

  it('feels one thing per update: game over, then a moment, then your turn', () => {
    const before = seen({ turn: 1 });
    expect(feedbackFor(before, seen({ turn: 0 }, { winner: 0 }), always('medium'))).toEqual({
      kind: 'gameOver',
      result: 'won',
    });
    expect(feedbackFor(before, seen({ turn: 0 }), always('medium'))).toEqual({
      kind: 'moment',
      strength: 'medium',
    });
    expect(feedbackFor(before, seen({ turn: 0 }), { moment: () => null })).toEqual({
      kind: 'yourTurn',
    });
  });

  it('starts a new round with "your turn" and no moment', () => {
    const moment = vi.fn(() => 'medium' as const);
    const finished = seen({ status: 'finished', turn: 1 }, { winner: 1 });
    expect(feedbackFor(finished, seen({ round: 1, turn: 0 }), { moment })).toEqual({
      kind: 'yourTurn',
    });
    expect(moment).not.toHaveBeenCalled();
  });

  it('buzzes the starting player when the second player joins', () => {
    expect(feedbackFor(seen({ status: 'waiting', players: [ADA] }), seen({ version: 1 }))).toEqual({
      kind: 'yourTurn',
    });
  });

  it('waits for the end of the setup before "your turn"', () => {
    // The state names the viewer's turn throughout; `inSetup` says nobody can move yet.
    const setup = new WeakSet<State>();
    const placing = seen();
    setup.add(placing.snapshot.state);
    const game: GameFeedback<State> = { inSetup: (state) => setup.has(state) };
    expect(feedbackFor(placing, seen({ version: 4 }), game)).toEqual({ kind: 'yourTurn' });
    const stillPlacing = seen({ version: 4 });
    setup.add(stillPlacing.snapshot.state);
    expect(feedbackFor(seen({ turn: 1 }), stillPlacing, game)).toBeNull();
  });
});
