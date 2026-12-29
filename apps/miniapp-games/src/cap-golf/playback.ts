// Cap Golf's match on screen. The state saves the last shot only, so a longer jump shows the board.
import type { GameSnapshot } from '@xesmona/games/api';
import { initialState, type PlayedShot, type State } from '@xesmona/games/cap-golf';
import { samePieces, shotPlayback } from '../slingshot/playback';

export type Snapshot = GameSnapshot<State>;

export const { open, enter, playback } = shotPlayback<State, PlayedShot>({
  piecesOf: (state) => state.pieces,
  last: (state) => state.last,
  beforeFirst: (state) => initialState(state.starting, state.hole),
  between: (from, to) => {
    const shot = to.last;
    return shot &&
      to.hole === from.hole &&
      to.shots === from.shots + 1 &&
      shot.seat === from.turn &&
      samePieces(from.pieces, shot.before)
      ? [{ shot, state: to }]
      : null;
  },
});
