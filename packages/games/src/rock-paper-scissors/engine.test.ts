import { describe, expect, it } from 'vitest';
import { rockPaperScissors } from '.';
import { chooseMove } from './ai';
import {
  HANDS,
  applyMove,
  awaiting,
  initialState,
  legalMoves,
  outcome,
  type Hand,
  type Seat,
  type State,
} from './engine';

function play(state: State, seat: Seat, hand: Hand): State {
  const result = applyMove(state, seat, hand);
  if (!result.ok) throw new Error(`${seat} ${hand}: ${result.reason}`);
  return result.state;
}

const throwHands = (a: Hand, b: Hand, state = initialState(0)) => play(play(state, 0, a), 1, b);

describe('rock, paper, scissors engine', () => {
  it('starts with no hands and every hand legal', () => {
    const state = initialState(1);
    expect(state).toEqual({ hands: [null, null], tie: null, attempt: 0, starting: 1, turn: 1 });
    expect(legalMoves(state)).toEqual([...HANDS]);
    expect(outcome(state)).toBeNull();
  });

  it.each([
    ['rock', 'scissors', 0],
    ['scissors', 'paper', 0],
    ['paper', 'rock', 0],
    ['scissors', 'rock', 1],
    ['paper', 'scissors', 1],
    ['rock', 'paper', 1],
  ] as const)('%s vs %s: seat %i wins', (a, b, winner) => {
    const state = throwHands(a, b);
    expect(outcome(state)).toEqual({ winner });
    expect(state.hands).toEqual([a, b]);
    expect(legalMoves(state)).toEqual([]);
  });

  it.each(HANDS)('a tie with %s clears the hands and counts the throw', (hand) => {
    const state = throwHands(hand, hand);
    expect(outcome(state)).toBeNull();
    expect(state).toMatchObject({ hands: [null, null], tie: hand, attempt: 1, turn: 0 });
    const next = throwHands('rock', 'paper', state);
    expect(outcome(next)).toEqual({ winner: 1 });
    expect(next.attempt).toBe(1);
  });

  it('waits on the seats still to choose, whoever starts', () => {
    expect(awaiting(initialState(1))).toEqual([0, 1]);
    const chosen = play(initialState(1), 0, 'rock');
    expect(awaiting(chosen)).toEqual([1]);
    expect(awaiting(play(chosen, 1, 'rock'))).toEqual([0, 1]);
    expect(awaiting(play(chosen, 1, 'paper'))).toEqual([]);
  });

  it('lets either seat choose first and never mutates the input', () => {
    const start = initialState(0);
    const state = play(start, 1, 'paper');
    expect(state.hands).toEqual([null, 'paper']);
    expect(state.turn).toBe(0);
    expect(start.hands).toEqual([null, null]);
  });

  it('refuses a second choice, a finished game and an unknown hand', () => {
    const chosen = play(initialState(0), 0, 'rock');
    expect(applyMove(chosen, 0, 'paper')).toEqual({ ok: false, reason: 'already_chosen' });
    const over = play(chosen, 1, 'paper');
    expect(applyMove(over, 0, 'rock')).toEqual({ ok: false, reason: 'finished' });
    expect(applyMove(chosen, 1, 'lizard' as Hand)).toEqual({ ok: false, reason: 'invalid_hand' });
  });

  it('parses and encodes moves', () => {
    expect(rockPaperScissors.parseMove({ hand: 2 })).toBe('scissors');
    expect(rockPaperScissors.parseMove({ hand: 3 })).toBeUndefined();
    expect(rockPaperScissors.parseMove({ cell: 0 })).toBeUndefined();
    expect(rockPaperScissors.encodeMove('paper')).toEqual({ hand: 1 });
  });
});

describe('rock, paper, scissors bot', () => {
  it('picks with the injected random source', () => {
    expect(chooseMove(initialState(0), 1, 'easy', () => 0)).toBe('rock');
    expect(chooseMove(initialState(0), 1, 'easy', () => 0.5)).toBe('paper');
    expect(chooseMove(initialState(0), 1, 'easy', () => 0.99)).toBe('scissors');
  });

  it("doesn't depend on the human's hand", () => {
    for (const hand of HANDS) {
      const state = play(initialState(0), 0, hand);
      expect(chooseMove(state, 1, 'easy', () => 0.4)).toBe('paper');
    }
  });
});
