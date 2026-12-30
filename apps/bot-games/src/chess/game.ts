// Chess: invited to in the chat, played in the Mini App (docs/games/chess.md).
import type { Seat } from '@xesmona/games';
import { ENDING_NAMES, chess, colorOf, ending, type State } from '@xesmona/games/chess';
import { miniAppGameKeyboard, type ChatGame } from '../games/invitations';
import type { Game } from '../games/model';

const prefix = 'ch';

/** The game message in the chat: White first, then why it ended and who won. */
export function gameText(game: Game<State>): string {
  const name = (seat: Seat) => game.players.find((p) => p.seat === seat)?.displayName ?? '…';
  const white = game.state.white;
  const label = (seat: Seat) => `${colorOf(game.state, seat) === 'w' ? '⚪' : '⚫'} ${name(seat)}`;
  const round = game.round > 0 ? ` · round ${game.round + 1}` : '';
  const header = `Chess${round}\n${label(white)} vs ${label(white === 0 ? 1 : 0)}`;

  if (game.status === 'expired') return `${header}\n\nThis game expired: nobody played for a week.`;
  if (game.status === 'finished') {
    const end = ending(game.state);
    const why = end ? `${ENDING_NAMES[end.reason]}\n` : '';
    const result = game.winnerSeat === null ? 'Draw! 🤝' : `${name(game.winnerSeat)} wins! 🎉`;
    return `${header}\n\n${why}${result}`;
  }
  // Moves happen in the Mini App; the chat message isn't edited per move (ADR 0008).
  return `${header}\n\nThe game is on: open it to play.`;
}

export const chessGame: ChatGame<State> = {
  engine: chess,
  name: 'Chess',
  command: 'chess',
  prefix,
  // Hard waits for a faster search (docs/plans/chess.md).
  botLevels: ['easy', 'normal'],
  play: {
    miniApp: true,
    view: (game, url) => ({
      text: gameText(game),
      keyboard: miniAppGameKeyboard(prefix, game, url),
    }),
  },
};
