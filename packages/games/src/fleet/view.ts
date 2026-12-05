// What each seat may see of a game (ADR 0016). The server sends clients only these views, so an
// opponent's ships never leave the server until they sink or the game ends.
import { other, type Seat, type TurnState } from '../engine';
import {
  isSunk,
  outcome,
  shotResult,
  sunkShips,
  type Ship,
  type ShotResult,
  type State,
} from './engine';

export interface ShotView {
  cell: number;
  result: ShotResult;
}

export interface FleetView extends TurnState {
  starting: Seat;
  /** Each seat has placed its fleet. */
  ready: [boolean, boolean];
  /**
   * The ships of each seat's fleet the viewer may see: their own fleet and the opponent's sunk
   * ships; a spectator, the sunk ships of both. Every ship once the game is over.
   */
  fleets: [Ship[], Ship[]];
  /** Each seat's shots at the other's grid, in order, with what each did. */
  shots: [ShotView[], ShotView[]];
}

export function viewFor(state: State, seat: Seat | null): FleetView {
  const over = outcome(state) !== null;
  const visible = (owner: Seat): Ship[] => {
    if (over || owner === seat) return state.fleets[owner] ?? [];
    return sunkShips(state, other(owner));
  };
  const shots = (shooter: Seat): ShotView[] =>
    state.shots[shooter].map((cell, i) => ({
      cell,
      // What it did when it was shot: a later shot can sink a ship hit earlier.
      result: shotResult(state, shooter, cell, state.shots[shooter].slice(0, i + 1)),
    }));
  return {
    turn: state.turn,
    starting: state.starting,
    ready: [state.fleets[0] !== null, state.fleets[1] !== null],
    fleets: [visible(0), visible(1)],
    shots: [shots(0), shots(1)],
  };
}

/** The cells of `owner`'s grid that `owner`'s opponent has hit. */
export const hitsOn = (view: FleetView, owner: Seat): number[] =>
  view.shots[other(owner)].filter((shot) => shot.result !== 'miss').map((shot) => shot.cell);

/** The ships of `owner` the viewer knows are sunk. */
export function sunkIn(view: FleetView, owner: Seat): Ship[] {
  const hits = hitsOn(view, owner);
  return view.fleets[owner].filter((ship) => isSunk(ship, hits));
}

/** How many of `owner`'s ships are sunk: every sinking shot sank one ship. */
export const shipsSunk = (view: FleetView, owner: Seat): number =>
  view.shots[other(owner)].filter((shot) => shot.result === 'sunk').length;
