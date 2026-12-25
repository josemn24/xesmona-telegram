// Three shots in a row, hit, hit and sunk: the opponent's longest ship goes down.
import {
  cellName,
  fleet,
  initialState,
  sunkShips,
  type Move,
  type Ship,
  type State,
} from '@xesmona/games/fleet';
import type { Scenario } from '../scenario';

const FLEETS: [Ship[], Ship[]] = [
  [
    { cell: 8, length: 4, vertical: true },
    { cell: 3, length: 3, vertical: false },
    { cell: 38, length: 3, vertical: true },
    { cell: 50, length: 2, vertical: false },
  ],
  [
    { cell: 34, length: 4, vertical: false },
    { cell: 6, length: 3, vertical: true },
    { cell: 56, length: 3, vertical: false },
    { cell: 9, length: 2, vertical: false },
  ],
];
/** Shots so far, by turns: each turn ends with a miss. */
const TURNS = [[18], [27], [9, 10, 29], [38, 46, 54, 36], [52], [60], [34, 26], [13]];
export const SHOTS = [35, 36, 37];

export function position(): State {
  const moves: Move[] = [
    { fleet: FLEETS[0] },
    { fleet: FLEETS[1] },
    ...TURNS.flat().map((shot) => ({ shot })),
  ];
  return moves.reduce<State>((state, move) => {
    const next = fleet.applyMove(state, state.turn, move);
    if (!next.ok) throw new Error(next.reason);
    return next.state;
  }, initialState(0));
}

export const fleetClip: Scenario = {
  id: 'sink-the-fleet',
  match: { engine: fleet, state: position(), players: ['Alex', 'Sam'], you: 0 },
  async play(stage) {
    await stage.wait(400);
    for (const shot of SHOTS) {
      const name = new RegExp(`^${cellName(shot)}:`);
      await stage.tapOn(stage.page.getByRole('gridcell', { name }));
      // Out of the way at once: the finger would cover the explosion.
      await stage.hideFinger(100);
      await stage.wait(300);
    }
    await stage.wait(1300);
  },
  reached: (state) => sunkShips(state as State, 0).some((ship) => ship.length === 4),
};
