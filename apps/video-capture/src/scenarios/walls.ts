// The opponent is three steps from the finish, and one wall sends them the long way round.
import { WALLS_VARIANT, type Move, type State } from '@xesmona/games/walls';
import type { Scenario } from '../scenario';
import { dragWall } from './wall-moves';

const { board, engine } = WALLS_VARIANT;

/** Seat 0 to move, from a position reached by two bots. */
export const position: State = {
  pawns: [75, 69],
  walls: {
    h: [0, 2, 7, 9, 11, 13, 21, 43, 46, 52, 61, 63],
    v: [6, 19, 35, 36, 38, 50],
  },
  wallsLeft: [2, 0],
  turn: 0,
  last: { kind: 'pawn', to: 69 },
};

export const WALL = { kind: 'wall', orientation: 'v', at: 53 } as const satisfies Move;

/** Steps the opponent needs to reach their finish line. */
export const opponentDistance = ({ walls, pawns }: State) =>
  board.distanceToGoal(board.blockedMask(walls), pawns[1], board.goalRow(1)) ?? Infinity;

/** The opponent sets off on what is now their shortest way. */
export function reply({ walls, pawns }: State): Move {
  const [, to] = board.shortestPath(board.blockedMask(walls), pawns[1], board.goalRow(1)) ?? [];
  if (to === undefined) throw new Error('The opponent has no way to go');
  return { kind: 'pawn', to };
}

export const wallsClip: Scenario = {
  id: 'walls',
  match: { engine, state: position, players: ['Alex', 'Sam'], you: 0 },
  async play(stage) {
    await stage.wait(400);
    await dragWall(stage, WALLS_VARIANT, WALL.orientation, WALL.at);
    await stage.hideFinger();
    await stage.wait(700);
    await stage.opponentMoves(reply(stage.backend.state as State));
    await stage.wait(1100);
  },
  reached: (state) => opponentDistance(state as State) === 15 && (state as State).turn === 0,
};
