// What each seat may see of a Cap Football round (ADR 0023). Only the formation setup hides
// anything: a seat never learns the opponent's formation before both have chosen. Once the
// pieces are on the pitch the view is the state itself.
import type { Seat } from '../engine';
import { isSetup, normalise, type State } from './engine';

/** During setup, `ready` says who has chosen; afterwards the view is exactly the state. */
export type CapsView = State & { ready?: [boolean, boolean] };

export function viewFor(state: State, seat: Seat | null): CapsView {
  const s = normalise(state);
  if (!isSetup(s)) return s;
  const [a, b] = s.formations;
  return {
    ...s,
    formations: [seat === 0 ? a : null, seat === 1 ? b : null],
    ready: [a !== null, b !== null],
  };
}

/** Nothing is hidden once both formations are in. False on any setup view too. */
export function isPublic(state: State): boolean {
  return !isSetup(state);
}
