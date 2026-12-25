// The competitive video's take 8: both players get ready, the countdown runs, and the clock starts.
import { fourInARow, initialState } from '@xesmona/games/four-in-a-row';
import { timeControlFor } from '@xesmona/games/clock';
import type { Scenario } from '../scenario';

const { baseMs } = timeControlFor(fourInARow.type)!;

export const readyLobbyClip: Scenario = {
  id: 'ready-lobby',
  match: {
    engine: fourInARow,
    state: initialState(0),
    players: ['Alex', 'Sam'],
    you: 0,
    clocks: [baseMs, baseMs],
    lobby: true,
  },
  async play(stage) {
    await stage.wait(400);
    await stage.opponentReady();
    await stage.wait(500);
    await stage.tapOn(stage.page.getByRole('button', { name: 'Ready', exact: true }));
    await stage.hideFinger();
    // The countdown, and the first clock already running.
    await stage.wait(3_900);
  },
  reached: (_state, _flagged, started) => started === true,
};
