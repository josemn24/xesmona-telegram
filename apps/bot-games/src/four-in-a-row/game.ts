// Four in a row: invited to in the chat, played in the Mini App (ADR 0007, ADR 0009).
import { fourInARow, type State } from '@xesmona/games/four-in-a-row';
import type { ChatGame } from '../games/invitations';
import { PREFIX } from './keyboard';
import { gameView } from './text';

export const fourInARowGame: ChatGame<State> = {
  engine: fourInARow,
  name: 'Four in a row',
  command: 'four',
  prefix: PREFIX,
  play: { miniApp: true, view: gameView },
};
