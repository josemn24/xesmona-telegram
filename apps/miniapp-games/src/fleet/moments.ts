// Sink the Fleet's own haptics (games/feedback.ts). Pure, so it is tested without a DOM.
import type { FleetView } from '@xesmona/games/fleet';
import type { GameFeedback } from '../games/feedback';
import { arrivedShots } from './cells';

export const FLEET_FEEDBACK: GameFeedback<FleetView> = {
  // The shots that arrived on either grid: yours, the opponent's or a bot's run. Sunk beats hit;
  // misses are no moment.
  moment: (previous, next) => {
    const results = [...arrivedShots(previous, next, 0), ...arrivedShots(previous, next, 1)].map(
      (shot) => shot.result,
    );
    if (results.includes('sunk')) return 'heavy';
    return results.includes('hit') ? 'medium' : null;
  },
  // The state names the starting seat's turn from the start, but nobody fires until both fleets
  // are placed: "your turn" then comes when the firing starts.
  inSetup: (view) => !(view.ready[0] && view.ready[1]),
};
