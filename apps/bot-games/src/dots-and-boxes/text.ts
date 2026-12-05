// User-facing texts (English for now; i18n will use Telegram's language_code).
import { BOT_LEVEL_NAMES, startingSeat, type Seat } from '@xesmona/games';
import { score, type State } from '@xesmona/games/dots-and-boxes';
import { miniAppGameKeyboard } from '../games/invitations';
import type { GameView } from '../games/render';
import type { Game } from '../games/store';
import { PREFIX } from './keyboard';

/** The seat that starts the round has red boxes, the other blue. */
export const boxOf = (seat: Seat, starting: Seat) => (seat === starting ? '🟥' : '🟦');

/** The game message in the chat: players, then the result with the final score. */
export function gameText(game: Game<State>): string {
  const starting = startingSeat(game.mode ?? 'pvp', game.round);
  const second: Seat = starting === 0 ? 1 : 0;
  const label = (seat: Seat) => {
    const player = game.players.find((p) => p.seat === seat);
    const name = player?.displayName ?? '…';
    const level =
      player?.kind === 'bot' && game.botLevel ? ` (${BOT_LEVEL_NAMES[game.botLevel]})` : '';
    return `${boxOf(seat, starting)} ${name}${level}`;
  };
  const round = game.round > 0 ? ` · round ${game.round + 1}` : '';
  const header = `Dots and boxes\n${label(starting)} vs ${label(second)}${round}`;

  if (game.status === 'expired') return `${header}\n\nThis game expired: nobody played for a week.`;
  if (game.status === 'finished') {
    const boxes = score(game.state);
    const tally = `${boxOf(starting, starting)} ${boxes[starting]} – ${boxes[second]} ${boxOf(second, starting)}`;
    if (game.result === 'draw') return `${header}\n\n${tally}\nDraw! 🤝`;
    const winner = game.players.find((p) => p.seat === game.winnerSeat);
    return winner?.kind === 'bot'
      ? `${header}\n\n${tally}\nThe bot wins! 🤖`
      : `${header}\n\n${tally}\n${winner?.displayName ?? '?'} wins! 🎉`;
  }
  // Moves happen in the Mini App; the chat message isn't edited per move (ADR 0008).
  return `${header}\n\nThe game is on: open it to play.`;
}

/** The message of a started game: players, then the result, and the Mini App link. */
export function gameView(game: Game<State>, miniAppUrl: string): GameView {
  return { text: gameText(game), keyboard: miniAppGameKeyboard(PREFIX, game, miniAppUrl) };
}
