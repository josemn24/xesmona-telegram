// The comeback: from 2–5 down, four lines in a row close the last five boxes.
import {
  dotsAndBoxes,
  HORIZONTAL_COUNT,
  initialState,
  outcome,
  type State,
} from '@xesmona/games/dots-and-boxes';
import type { Scenario } from '../scenario';

/** Lines drawn so far by two bots, from an empty board, seat 0 first. */
const OPENING = [
  3, 18, 25, 24, 21, 12, 19, 15, 14, 2, 23, 11, 27, 22, 1, 13, 4, 29, 30, 26, 8, 5, 17, 16, 0, 10,
  7,
];
export const LINES = [20, 6, 9, 28];

export function position(): State {
  return OPENING.reduce((state, line) => {
    const next = dotsAndBoxes.applyMove(state, state.turn, line);
    if (!next.ok) throw new Error(next.reason);
    return next.state;
  }, initialState(0));
}

export const dotsAndBoxesClip: Scenario = {
  id: 'dots-and-boxes',
  match: { engine: dotsAndBoxes, state: position(), players: ['Alex', 'Sam'], you: 0 },
  async play(stage) {
    await stage.wait(300);
    for (const line of LINES) {
      const name = `${line < HORIZONTAL_COUNT ? 'Horizontal' : 'Vertical'} line ${line + 1}`;
      await stage.tapOn(stage.page.getByRole('button', { name, exact: true }));
      await stage.wait(120);
    }
    await stage.hideFinger();
    await stage.wait(1200);
  },
  reached(state) {
    const result = outcome(state as State);
    return result !== null && result !== 'draw' && result.winner === 0;
  },
};
