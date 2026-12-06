// User-facing texts (English for now; i18n will use Telegram's language_code).
import { BOT_LEVEL_NAMES } from '@xesmona/games';
import { markOf, outcome, startingSeat, type Seat, type State } from '@xesmona/games/tic-tac-toe';
import type { GameView } from '../games/render';
import { MARK_EMOJI, boardKeyboard } from './keyboard';
import type { Game } from '../games/model';

export function boardText(game: Game<State>): string {
  const starting = startingSeat(game.mode ?? 'pvp', game.round);
  const label = (seat: Seat) => {
    const player = game.players.find((p) => p.seat === seat);
    const name = player?.displayName ?? '…';
    const level =
      player?.kind === 'bot' && game.botLevel ? ` (${BOT_LEVEL_NAMES[game.botLevel]})` : '';
    return `${MARK_EMOJI[markOf(seat, starting)]} ${name}${level}`;
  };
  const round = game.round > 0 ? ` · round ${game.round + 1}` : '';
  const header = `${label(starting)} vs ${label(starting === 0 ? 1 : 0)}${round}`;

  if (game.status === 'expired') return `${header}\n\nThis game expired: nobody played for a week.`;
  const result = outcome(game.state);
  if (result === 'draw') return `${header}\n\nDraw! 🤝`;
  if (result) {
    const winner = game.players.find((p) => p.seat === result.winner);
    return winner?.kind === 'bot'
      ? `${header}\n\nThe bot wins! 🤖`
      : `${header}\n\n${winner?.displayName ?? '?'} wins! 🎉`;
  }
  return `${header}\n\nTurn: ${label(game.state.turn)}`;
}

/** The message of a started game: the board, then the result. */
export function boardView(game: Game<State>): GameView {
  return { text: boardText(game), keyboard: boardKeyboard(game) };
}
