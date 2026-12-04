// User-facing texts (English for now; i18n will use Telegram's language_code).
import { BOT_LEVEL_NAMES, startingSeat, type Seat } from '@xesmona/games';
import type { State } from '@xesmona/games/four-in-a-row';
import { miniAppGameKeyboard } from '../games/invitations';
import type { GameView } from '../games/render';
import type { Game } from '../games/store';
import { PREFIX } from './keyboard';

/** The seat that starts the round plays red. */
export const discOf = (seat: Seat, starting: Seat) => (seat === starting ? '🔴' : '🟡');

/** The game message in the chat: players, whose turn it is or the result. */
export function gameText(game: Game<State>): string {
  const starting = startingSeat(game.mode ?? 'pvp', game.round);
  const label = (seat: Seat) => {
    const player = game.players.find((p) => p.seat === seat);
    const name = player?.displayName ?? '…';
    const level =
      player?.kind === 'bot' && game.botLevel ? ` (${BOT_LEVEL_NAMES[game.botLevel]})` : '';
    return `${discOf(seat, starting)} ${name}${level}`;
  };
  const round = game.round > 0 ? ` · round ${game.round + 1}` : '';
  const header = `Four in a row\n${label(starting)} vs ${label(starting === 0 ? 1 : 0)}${round}`;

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

/** The message of a started game: players, then the result, and the Mini App link. */
export function gameView(game: Game<State>, miniAppUrl: string): GameView {
  return { text: gameText(game), keyboard: miniAppGameKeyboard(PREFIX, game, miniAppUrl) };
}
