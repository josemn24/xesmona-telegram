// Take 6: both players are down to their last seconds. The recorded one makes a double threat in
// time; the opponent thinks for too long and loses on time.
import { fourInARow, type State } from '@xesmona/games/four-in-a-row';
import type { Scenario } from '../scenario';
import { position, tapColumn, THREAT } from './four-in-a-row';

/** Both under 10 s, when the clocks are red and show tenths. */
const CLOCKS: [number, number] = [6400, 2300];

export const clocksClip: Scenario = {
  id: 'clocks',
  match: {
    engine: fourInARow,
    state: position(),
    players: ['Alex', 'Sam'],
    you: 0,
    clocks: CLOCKS,
  },
  async play(stage) {
    await stage.startClock();
    await stage.wait(700);
    await tapColumn(stage, THREAT);
    await stage.hideFinger();
    await stage.wait(CLOCKS[1] + 1100);
  },
  reached: (state, flagged) => flagged === true && (state as State).turn === 1,
};
