// Wall Race: Walls' rules on a 9×13 board, both pawns racing to the top (docs/games/wall-race.md).
// Invited to in the chat, played in the Mini App; its texts are Walls' (ADR 0013).
import { wallRace, type State } from '@xesmona/games/walls';
import type { ChatGame } from '../games/invitations';
import { wallsGameView } from '../walls/text';
import { PREFIX } from './keyboard';

export const wallRaceGame: ChatGame<State> = {
  engine: wallRace,
  name: 'Wall Race',
  command: 'wallsrace',
  prefix: PREFIX,
  play: {
    miniApp: true,
    view: wallsGameView({ name: 'Wall Race', prefix: PREFIX, wins: 'wins the race!' }),
  },
};
