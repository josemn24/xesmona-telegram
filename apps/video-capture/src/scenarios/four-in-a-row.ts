// A double threat: the opponent can only block one side, and the fourth disc falls on the other.
import { fourInARow, initialState, outcome, type State } from '@xesmona/games/four-in-a-row';
import type { Scenario } from '../scenario';
import type { Stage } from '../stage';

/** Columns played so far, from an empty board, red first. */
const OPENING = [0, 4, 2, 5, 4, 3, 6, 0, 3, 3, 4, 1, 4, 4];
export const THREAT = 5;
export const BLOCK = 2;
export const WIN = 3;

export function position(): State {
  return OPENING.reduce((state, column) => {
    const next = fourInARow.applyMove(state, state.turn, column);
    if (!next.ok) throw new Error(next.reason);
    return next.state;
  }, initialState(0));
}

export async function tapColumn(stage: Stage, column: number) {
  const box = await stage.page
    .getByRole('button', { name: `Column ${column + 1}`, exact: true })
    .boundingBox();
  if (!box) throw new Error(`Column ${column + 1} is not on screen`);
  await stage.tap({ x: box.x + box.width / 2, y: box.y + box.height * 0.3 });
}

export const fourInARowClip: Scenario = {
  id: 'four-in-a-row',
  match: { engine: fourInARow, state: position(), players: ['Alex', 'Sam'], you: 0 },
  async play(stage) {
    await stage.wait(300);
    await tapColumn(stage, THREAT);
    await stage.wait(550);
    await stage.opponentMoves(BLOCK);
    await stage.wait(450);
    await tapColumn(stage, WIN);
    await stage.hideFinger();
    await stage.wait(1300);
  },
  reached(state) {
    const result = outcome(state as State);
    return result !== null && result !== 'draw' && result.winner === 0;
  },
};
