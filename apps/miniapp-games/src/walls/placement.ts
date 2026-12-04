// What a wall drop does: a move to send, or the notice that says why not. Pure: tested without
// a DOM. The server checks every move again; these only spare a round trip.
import type { Seat } from '@xesmona/games';
import {
  WALLS_RULES,
  type Move,
  type MoveError,
  type Orientation,
  type Rules,
  type State,
} from '@xesmona/games/walls';

/** Notices for moves the engine refuses before sending (also passed to useGame). */
export const MOVE_ERRORS: Partial<Record<MoveError, string>> = {
  invalid_square: "You can't move there.",
  wall_overlaps: 'That wall overlaps another one.',
  wall_blocks_path: 'That wall would close a path.',
  no_walls_left: 'You have no walls left.',
};

export const OFF_BOARD = 'Drop the wall on the board.';

export type DropResult = { place: Move } | { notice: string };

/** `at` is null when the wall was dropped off the board. `rules` are the game's (Walls by default). */
export function dropResult(
  state: State,
  seat: Seat,
  orientation: Orientation,
  at: number | null,
  rules: Rules = WALLS_RULES,
): DropResult {
  if (at === null) return { notice: OFF_BOARD };
  const error = rules.wallError(state, seat, orientation, at);
  if (error) return { notice: MOVE_ERRORS[error] ?? "That wall can't go there." };
  return { place: { kind: 'wall', orientation, at } };
}
