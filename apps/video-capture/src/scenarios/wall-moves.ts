// The gestures of the games played by Walls' rules (Walls, Wall Race): dragging a wall from the
// tray and tapping a square.
import type { Orientation, WallsVariant } from '@xesmona/games/walls';
import type { Stage } from '../stage';

/** The Mini App's board drawing: a square's side and the margin around the squares. */
const CELL = 100;
const MARGIN = 52;
/** The Mini App aims a wall this far above the finger, so a thumb doesn't hide it. */
const AIM_ABOVE = 40;

/** Drags a wall to its anchor, on a board that isn't turned (seat 0's). */
export async function dragWall(
  stage: Stage,
  { board }: WallsVariant,
  orientation: Orientation,
  at: number,
) {
  const name = orientation === 'h' ? /^Horizontal wall/ : /^Vertical wall/;
  const from = await stage.centreOf(stage.page.getByRole('button', { name }));
  const box = await stage.page.getByRole('grid').boundingBox();
  if (!box) throw new Error('The board is not on screen');
  const scale = box.width / (board.columns * CELL + 2 * MARGIN);
  const to = {
    x: box.x + (MARGIN + (board.anchorColumn(at) + 1) * CELL) * scale,
    y: box.y + (MARGIN + (board.anchorRow(at) + 1) * CELL) * scale + AIM_ABOVE,
  };
  await stage.drag(from, (t) =>
    Promise.resolve({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }),
  );
}

export function tapSquare(stage: Stage, { notation }: WallsVariant, square: number) {
  const name = `Move to ${notation.squareName(square)}`;
  return stage.tapOn(stage.page.getByRole('button', { name, exact: true }));
}
