// Tic-tac-toe in the chat: played on the message itself, with a 3×3 inline keyboard (ADR 0006).
import { ticTacToe, type State } from '@xesmona/games/tic-tac-toe';
import type { ChatGame } from '../games/invitations';
import { registerMoves } from './handlers';
import { PREFIX } from './keyboard';
import { boardView } from './text';

export const ticTacToeGame: ChatGame<State> = {
  engine: ticTacToe,
  name: 'tic-tac-toe',
  command: 'three',
  aliases: ['play'],
  prefix: PREFIX,
  play: { miniApp: false, view: boardView },
  register: registerMoves,
};
