// Sink the Fleet rules (docs/games/sink-the-fleet.md). Pure: no dependency on grammY, Supabase
// or React. Each seat hides a fleet on its own 8×8 grid, then they shoot at each other's grid;
// a hit or a sunk ship shoots again (ADR 0015). Whether a shot hit and which ships are sunk are
// worked out from `fleets` and `shots`, never stored.

import { other, type MoveResult as Result, type Outcome, type Seat } from '../engine';

export { other, startingSeat, type Mode, type Outcome, type Seat } from '../engine';

/** Columns and rows of each grid: A–H and 1–8. A cell is `row * SIZE + column`, 0..63. */
export const SIZE = 8;
export const CELL_COUNT = SIZE * SIZE;
/** The ships' lengths: 12 cells in all. A fifth ship of 2 is a one-constant change. */
export const FLEET: readonly number[] = [4, 3, 3, 2];

/** A straight ship; `cell` is its top-left cell. */
export interface Ship {
  cell: number;
  length: number;
  vertical: boolean;
}

export interface State {
  /** Each seat's fleet, or null until that seat is ready. */
  fleets: [Ship[] | null, Ship[] | null];
  /** The cells each seat has shot at on the other seat's grid, in order. */
  shots: [number[], number[]];
  /** The seat that shoots first. */
  starting: Seat;
  /** During setup only informational (ADR 0014): the seat still to place. Then the seat to shoot. */
  turn: Seat;
}

export type Move = { fleet: Ship[] } | { shot: number };

export type MoveError =
  | 'already_placed'
  | 'invalid_fleet'
  | 'not_ready'
  | 'not_your_turn'
  | 'already_shot'
  | 'invalid_cell'
  | 'finished';

export type MoveResult = Result<State, MoveError>;

export type ShotResult = 'miss' | 'hit' | 'sunk';

export const rowOf = (cell: number) => Math.floor(cell / SIZE);
export const columnOf = (cell: number) => cell % SIZE;
export const isCell = (cell: number) => Number.isInteger(cell) && cell >= 0 && cell < CELL_COUNT;

/** "A1" for cell 0, "H8" for cell 63. */
export const cellName = (cell: number) =>
  `${String.fromCharCode(65 + columnOf(cell))}${rowOf(cell) + 1}`;

/** The ship lies inside the grid. */
export function onGrid(ship: Ship): boolean {
  if (!isCell(ship.cell) || !Number.isInteger(ship.length) || ship.length < 1) return false;
  const end = (ship.vertical ? rowOf(ship.cell) : columnOf(ship.cell)) + ship.length - 1;
  return end < SIZE;
}

/** The cells a ship covers, from its top-left cell. */
export function shipCells(ship: Ship): number[] {
  const step = ship.vertical ? SIZE : 1;
  return Array.from({ length: ship.length }, (_, i) => ship.cell + i * step);
}

/** Two cells are the same or neighbours, also diagonally. */
const near = (a: number, b: number) =>
  Math.abs(rowOf(a) - rowOf(b)) <= 1 && Math.abs(columnOf(a) - columnOf(b)) <= 1;

/** Two ships overlap or touch, also diagonally. */
export function touching(a: Ship, b: Ship): boolean {
  const cells = shipCells(b);
  return shipCells(a).some((cell) => cells.some((other) => near(cell, other)));
}

/** The cells around a ship, inside the grid, not part of it: water once the ship sinks. */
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

/** `ship` may take the place of `fleet[index]`: inside the grid and touching no other ship. */
export function fits(fleet: readonly Ship[], index: number, ship: Ship): boolean {
  return onGrid(ship) && fleet.every((other, i) => i === index || !touching(ship, other));
}

/** The fleet has the ships of `FLEET`, inside the grid, none overlapping or touching. */
export function validFleet(fleet: readonly Ship[]): boolean {
  const lengths = fleet.map((ship) => ship.length).sort((a, b) => b - a);
  const wanted = [...FLEET].sort((a, b) => b - a);
  if (lengths.length !== wanted.length || lengths.some((length, i) => length !== wanted[i])) {
    return false;
  }
  return fleet.every((ship, index) => fits(fleet, index, ship));
}

/** The ship is sunk by `shots`: every one of its cells was shot. */
export const isSunk = (ship: Ship, shots: readonly number[]) =>
  shipCells(ship).every((cell) => shots.includes(cell));

/** The ships of `seat`'s opponent that `seat` has sunk. */
export function sunkShips(state: State, seat: Seat): Ship[] {
  const fleet = state.fleets[other(seat)] ?? [];
  return fleet.filter((ship) => isSunk(ship, state.shots[seat]));
}

/** What `seat`'s shot at `cell` did, given the shots made so far (including it). */
export function shotResult(state: State, seat: Seat, cell: number, shots = state.shots[seat]) {
  const ship = (state.fleets[other(seat)] ?? []).find((s) => shipCells(s).includes(cell));
  if (!ship) return 'miss' satisfies ShotResult;
  return (isSunk(ship, shots) ? 'sunk' : 'hit') satisfies ShotResult;
}

export const isReady = (state: State) => state.fleets[0] !== null && state.fleets[1] !== null;

/**
 * The seats the game waits on (ADR 0018): during setup, every seat still to place its fleet (both
 * at first, while `turn` names only one); then the seat to shoot, until the game ends.
 */
export function awaiting(state: State): Seat[] {
  if (!isReady(state)) return ([0, 1] as const).filter((seat) => state.fleets[seat] === null);
  return outcome(state) ? [] : [state.turn];
}

/** `seat`'s hits, its shots, and how many of its own ships are still afloat. */
export function stats(state: State, seat: Seat): { hits: number; shots: number; afloat: number } {
  const target = new Set((state.fleets[other(seat)] ?? []).flatMap(shipCells));
  const hits = state.shots[seat].filter((cell) => target.has(cell)).length;
  const afloat = (state.fleets[seat] ?? []).length - sunkShips(state, other(seat)).length;
  return { hits, shots: state.shots[seat].length, afloat };
}

export function initialState(starting: Seat): State {
  return { fleets: [null, null], shots: [[], []], starting, turn: starting };
}

export function outcome(state: State): Outcome {
  if (!isReady(state)) return null;
  for (const seat of [0, 1] as const) {
    if (sunkShips(state, seat).length === state.fleets[other(seat)]?.length) {
      return { winner: seat };
    }
  }
  return null;
}

export function legalMoves(state: State): Move[] {
  if (!isReady(state) || outcome(state)) return [];
  const shots = state.shots[state.turn];
  return Array.from({ length: CELL_COUNT }, (_, cell) => cell)
    .filter((cell) => !shots.includes(cell))
    .map((shot) => ({ shot }));
}

function placeFleet(state: State, seat: Seat, fleet: Ship[]): MoveResult {
  if (state.fleets[seat] !== null) return { ok: false, reason: 'already_placed' };
  if (!validFleet(fleet)) return { ok: false, reason: 'invalid_fleet' };
  const fleets: State['fleets'] = [...state.fleets];
  fleets[seat] = fleet.map(({ cell, length, vertical }) => ({ cell, length, vertical }));
  // Until both are ready, `turn` is the seat still to place; then the first to shoot.
  const turn = fleets[other(seat)] === null ? other(seat) : state.starting;
  return { ok: true, state: { ...state, fleets, turn } };
}

function shoot(state: State, seat: Seat, cell: number): MoveResult {
  if (!isCell(cell)) return { ok: false, reason: 'invalid_cell' };
  if (outcome(state)) return { ok: false, reason: 'finished' };
  if (!isReady(state)) return { ok: false, reason: 'not_ready' };
  if (state.turn !== seat) return { ok: false, reason: 'not_your_turn' };
  if (state.shots[seat].includes(cell)) return { ok: false, reason: 'already_shot' };
  const shots: State['shots'] = [...state.shots];
  shots[seat] = [...state.shots[seat], cell];
  // A hit or a sunk ship shoots again (ADR 0015); a miss passes the turn.
  const turn = shotResult(state, seat, cell, shots[seat]) === 'miss' ? other(seat) : seat;
  return { ok: true, state: { ...state, shots, turn } };
}

export function applyMove(state: State, seat: Seat, move: Move): MoveResult {
  return 'fleet' in move ? placeFleet(state, seat, move.fleet) : shoot(state, seat, move.shot);
}
