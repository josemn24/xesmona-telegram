// Dots and boxes' own haptics (games/feedback.ts). Pure, so it is tested without a DOM.
import type { State } from '@xesmona/games/dots-and-boxes';
import type { GameFeedback } from '../games/feedback';

const closed = (state: State) => state.boxes.filter((owner) => owner !== null).length;

export const DOTS_AND_BOXES_FEEDBACK: GameFeedback<State> = {
  // A box closed, by anyone: one buzz per update, even for a line that closes two boxes or a
  // bot's run. Fewer boxes means the board was reset, which isn't a moment.
  moment: (previous, next) => (closed(next) > closed(previous) ? 'medium' : null),
};
