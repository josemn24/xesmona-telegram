// The opponent is one step from the finish: a wall stops them, they step aside into the way, and
// the recorded player jumps over them to win.
import { WALL_RACE_VARIANT, type Move, type State } from '@xesmona/games/walls';
import type { Scenario } from '../scenario';
import { dragWall, tapSquare } from './wall-moves';

const { board, engine, rules } = WALL_RACE_VARIANT;

/** Seat 0 to move. */
export const position: State = {
  pawns: [board.square(2, 4), board.square(1, 5)],
  walls: { h: [17, 34, 45, 60, 70], v: [14, 27, 49, 54, 75] },
  wallsLeft: [6, 8],
  turn: 0,
  last: { kind: 'pawn', to: board.square(1, 5) },
};

export const WALL = {
  kind: 'wall',
  orientation: 'h',
  at: board.anchor(0, 5),
} as const satisfies Move;
export const SIDESTEP: Move = { kind: 'pawn', to: board.square(1, 4) };
export const JUMP = { kind: 'pawn', to: board.square(0, 4) } as const satisfies Move;

export const wallRaceClip: Scenario = {
  id: 'wall-race',
  match: { engine, state: position, players: ['Alex', 'Sam'], you: 0 },
  async play(stage) {
    await stage.wait(300);
    await dragWall(stage, WALL_RACE_VARIANT, WALL.orientation, WALL.at);
    await stage.wait(500);
    await stage.opponentMoves(SIDESTEP);
    await stage.wait(350);
    await tapSquare(stage, WALL_RACE_VARIANT, JUMP.to);
    await stage.hideFinger();
    await stage.wait(1300);
  },
  reached(state) {
    const result = rules.outcome(state as State);
    return result !== null && result !== 'draw' && result.winner === 0;
  },
};
