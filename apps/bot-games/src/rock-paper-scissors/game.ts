// Rock, paper, scissors in the chat: one throw per game, both players choose at the same time
// and the hands are revealed together (ADR 0014). A single, random bot level.
import { rockPaperScissors, type State } from '@xesmona/games/rock-paper-scissors';
import type { ChatGame } from '../games/invitations';
import { registerMoves } from './handlers';
import { PREFIX } from './keyboard';
import { throwView } from './text';

export const rockPaperScissorsGame: ChatGame<State> = {
  engine: rockPaperScissors,
  name: 'rock, paper, scissors',
  command: 'rps',
  prefix: PREFIX,
  play: { miniApp: false, view: throwView },
  botLevels: ['easy'],
  register: registerMoves,
};
