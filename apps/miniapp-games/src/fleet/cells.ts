// What each cell of a grid shows, from a seat's view (ADR 0016). Pure, so it is tested without a
// DOM.
import { other, type Seat } from '@xesmona/games';
import {
  CELL_COUNT,
  FLEET,
  SIZE,
  columnOf,
  rowOf,
  shipCells,
  sunkIn,
  type FleetView,
  type Ship,
} from '@xesmona/games/fleet';

/**
 * `ship`: a ship cell nobody has shot (only on your own grid, or at the end); `water`: a cell next
 * to a sunk ship, which can't hold a ship.
 */
export type CellState = 'empty' | 'ship' | 'miss' | 'hit' | 'sunk' | 'water';

/** The cells around a ship, inside the grid, not part of it. */
export function around(ship: Ship): number[] {
  const cells = shipCells(ship);
  const near = new Set<number>();
  for (const cell of cells) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const row = rowOf(cell) + dr;
        const column = columnOf(cell) + dc;
        if (row >= 0 && row < SIZE && column >= 0 && column < SIZE) near.add(row * SIZE + column);
      }
    }
  }
  return [...near].filter((cell) => !cells.includes(cell));
}

/** The 64 cells of `owner`'s grid as the viewer sees them. */
export function cellStates(view: FleetView, owner: Seat): CellState[] {
  const states = Array<CellState>(CELL_COUNT).fill('empty');
  for (const ship of view.fleets[owner]) for (const cell of shipCells(ship)) states[cell] = 'ship';
  for (const shot of view.shots[other(owner)])
    states[shot.cell] = shot.result === 'miss' ? 'miss' : 'hit';
  for (const ship of sunkIn(view, owner)) {
    for (const cell of around(ship)) if (states[cell] === 'empty') states[cell] = 'water';
    for (const cell of shipCells(ship)) states[cell] = 'sunk';
  }
  return states;
}

/** The last shot at `owner`'s grid, to highlight it. */
export const lastShotAt = (view: FleetView, owner: Seat): number | undefined =>
  view.shots[other(owner)].at(-1)?.cell;

/** `owner`'s ships, longest first, each with whether the viewer knows it is sunk. */
export function shipsLeft(view: FleetView, owner: Seat): { length: number; sunk: boolean }[] {
  const sunk = sunkIn(view, owner).map((ship) => ship.length);
  return [...FLEET]
    .sort((a, b) => b - a)
    .map((length) => {
      const index = sunk.indexOf(length);
      if (index >= 0) sunk.splice(index, 1);
      return { length, sunk: index >= 0 };
    });
}

/** The ship moved so that its cell `grab` (an index along it) lands on `cell`. */
export function moveShip(ship: Ship, grab: number, cell: number): Ship {
  const row = rowOf(cell) - (ship.vertical ? grab : 0);
  const column = columnOf(cell) - (ship.vertical ? 0 : grab);
  // Off the grid stays off the grid: `fits` refuses it, rather than wrapping to another row.
  if (row < 0 || column < 0 || column >= SIZE) return { ...ship, cell: -1 };
  return { ...ship, cell: row * SIZE + column };
}
