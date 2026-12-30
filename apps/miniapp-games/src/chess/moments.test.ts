import { applyMove, initialState, type State } from '@xesmona/games/chess';
import { expect, it } from 'vitest';
import { CHESS_FEEDBACK } from './moments';

/** Every state of a game, from the start. */
const statesOf = (moves: string) =>
  moves.split(' ').reduce<State[]>(
    (states, text) => {
      const state = states.at(-1)!;
      const move = { from: text.slice(0, 2), to: text.slice(2) };
      const next = applyMove(state, state.turn, move);
      if (!next.ok) throw new Error(`${text}: ${next.reason}`);
      return [...states, next.state];
    },
    [initialState(0)],
  );

it('buzzes on a capture and harder on a check, by either player', () => {
  const states = statesOf('e2e4 d7d5 e4d5 d8d5 b1c3 d5e5');
  const felt = states.slice(1).map((next, i) => CHESS_FEEDBACK.moment?.(states[i]!, next));
  expect(felt).toEqual([null, null, 'medium', 'medium', null, 'heavy']);
});

it('stays quiet when the server repeats a position or takes a refused move back', () => {
  const [before, , , , , quiet, check] = statesOf('e2e4 d7d5 e4d5 d8d5 b1c3 d5e5');
  expect(CHESS_FEEDBACK.moment?.(check!, structuredClone(check!))).toBeNull();
  expect(CHESS_FEEDBACK.moment?.(check!, quiet!)).toBeNull();
  expect(CHESS_FEEDBACK.moment?.(check!, before!)).toBeNull();
});
