// Sink the Fleet: invited to in the chat, played in the Mini App, where each player sees only
// their own view of the game (ADR 0007, ADR 0009, ADR 0016). No bot in phase 1.
import { fleet, type State } from '@xesmona/games/fleet';
import type { ChatGame } from '../games/invitations';
import { PREFIX } from './keyboard';
import { gameView } from './text';

export const fleetGame: ChatGame<State> = {
  engine: fleet,
  name: 'Sink the Fleet',
  command: 'fleet',
  prefix: PREFIX,
  play: { miniApp: true, view: gameView },
};
