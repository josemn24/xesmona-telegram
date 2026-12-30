// Positions to start from in the Lab, as the names of their cells in the order they were played.
import { CELLS, applyMove, initialState, type State } from '@xesmona/games/five-in-a-row';
import { cellName } from './points';

const BY_NAME = new Map(Array.from({ length: CELLS }, (_, cell) => [cellName(cell), cell]));

/** The position after those stones, Black being seat 0. The engine refuses an impossible one. */
const read = (names: string): State =>
  names.split(' ').reduce((state, name) => {
    const next = applyMove(state, state.turn, BY_NAME.get(name) ?? -1);
    if (!next.ok) throw new Error(`${name}: ${next.reason}`);
    return next.state;
  }, initialState(0));

export interface Sample {
  name: string;
  hint: string;
  state: State;
}

export const SAMPLES: readonly Sample[] = [
  { name: 'Start', hint: 'Black starts, anywhere.', state: initialState(0) },
  {
    name: 'Black wins',
    hint: 'Black has an open four: F10 or F5.',
    state: read('F6 G7 F9 G6 F8 G5 F7 E4'),
  },
  {
    name: 'Crowded',
    hint: 'Stones everywhere, to try the gaps between them.',
    state: read(
      'F6 G7 C6 E6 F8 F7 H7 E8 E7 D6 G5 H4 D8 C9 G8 H9 F4 F3 G4 E4 H5 I4 D5 C4 I6 J7 H6 J6 I8 J9 B7 A8',
    ),
  },
];
