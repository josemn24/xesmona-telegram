// Walls: invited to in the chat, played in the Mini App (ADR 0007, ADR 0009, ADR 0012).
import { walls, type State } from '@xesmona/games/walls';
import type { ChatGame } from '../games/invitations';
import { PREFIX } from './keyboard';
import { gameView } from './text';

export const wallsGame: ChatGame<State> = {
  engine: walls,
  name: 'Walls',
  command: 'walls',
  prefix: PREFIX,
  play: { miniApp: true, view: gameView },
};
