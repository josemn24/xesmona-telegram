// Dots and boxes: invited to in the chat, played in the Mini App (ADR 0007, ADR 0009, ADR 0015).
import { dotsAndBoxes, type State } from '@xesmona/games/dots-and-boxes';
import type { ChatGame } from '../games/invitations';
import { PREFIX } from './keyboard';
import { gameView } from './text';

export const dotsAndBoxesGame: ChatGame<State> = {
  engine: dotsAndBoxes,
  name: 'Dots and boxes',
  command: 'boxes',
  prefix: PREFIX,
  play: { miniApp: true, view: gameView },
};
