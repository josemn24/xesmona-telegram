// Cap Sumo's match on screen. The state saves the last shot only, so a longer jump shows the board.
import type { GameSnapshot } from '@xesmona/games/api';
import type { LastShot, State } from '@xesmona/games/cap-sumo';
import { samePieces, shotPlayback } from '../slingshot/playback';

export type Snapshot = GameSnapshot<State>;

export const { open, enter, playback } = shotPlayback<State, LastShot>({
  piecesOf: (state) => state.caps,
  last: (state) => state.last,
  beforeFirst: (_, { before, seat }) => ({ caps: before, shots: 0, turn: seat, last: null }),
  between: (from, to) => {
    const shot = to.last;
    return shot &&
      to.shots === from.shots + 1 &&
      shot.seat === from.turn &&
      samePieces(from.caps, shot.before)
      ? [{ shot, state: to }]
      : null;
  },
});
