// Five in a row: invited to in the chat, played in the Mini App (docs/games/five-in-a-row.md).
import { BOT_LEVEL_NAMES, other, type Seat } from '@xesmona/games';
import { blackSeat, fiveInARow, type State } from '@xesmona/games/five-in-a-row';
import type { ChatGame } from '../games/chat-game';
import { miniAppGameKeyboard } from '../games/keyboards';
import type { Game } from '../games/model';

const prefix = 'c5';

/** The game message in the chat: Black first, then the result. */
export function gameText(game: Game<State>): string {
  const black = blackSeat(game.state);
  const label = (seat: Seat) => {
    const player = game.players.find((p) => p.seat === seat);
    const level =
      player?.kind === 'bot' && game.botLevel ? ` (${BOT_LEVEL_NAMES[game.botLevel]})` : '';
    return `${seat === black ? '⚫' : '⚪'} ${player?.displayName ?? '…'}${level}`;
  };
  const round = game.round > 0 ? ` · round ${game.round + 1}` : '';
  const header = `Five in a row\n${label(black)} vs ${label(other(black))}${round}`;

  if (game.status === 'expired') return `${header}\n\nThis game expired: nobody played for a week.`;
  if (game.status === 'finished') {
    if (game.result === 'draw') return `${header}\n\nDraw! 🤝`;
    const winner = game.players.find((p) => p.seat === game.winnerSeat);
    return winner?.kind === 'bot'
      ? `${header}\n\nThe bot wins! 🤖`
      : `${header}\n\n${winner?.displayName ?? '?'} wins! 🎉`;
  }
  // Moves happen in the Mini App; the chat message isn't edited per move (ADR 0008).
  return `${header}\n\nThe game is on: open it to play.`;
}

export const fiveInARowGame: ChatGame<State> = {
  engine: fiveInARow,
  name: 'Five in a row',
  command: 'five',
  prefix,
  play: {
    miniApp: true,
    view: (game, url) => ({
      text: gameText(game),
      keyboard: miniAppGameKeyboard(prefix, game, url),
    }),
  },
};
