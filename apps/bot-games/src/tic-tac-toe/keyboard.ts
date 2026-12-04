// The board in the chat: one button per cell, then a rematch once the game is over (format in
// ADR 0006). Invitation buttons are shared (games/invitations.ts).
import { gameIdToHex } from '@xesmona/games/api';
import { markOf, outcome, startingSeat, type State } from '@xesmona/games/tic-tac-toe';
import { InlineKeyboard } from 'grammy';
import { callbackData } from '../games/callback';
import { rematchData } from '../games/invitations';
import type { Game } from '../games/store';

/** Starts tic-tac-toe's callback_data: `ttj`, `ttl`, `tti`, `ttr`, and `ttt` for moves. */
export const PREFIX = 'tt';

export const MARK_EMOJI = { X: '❌', O: '⭕' } as const;

export function boardKeyboard(game: Game<State>): InlineKeyboard {
  const starting = startingSeat(game.mode ?? 'pvp', game.round);
  const keyboard = new InlineKeyboard();
  game.state.cells.forEach((seat, cell) => {
    const label = seat === null ? '·' : MARK_EMOJI[markOf(seat, starting)];
    keyboard.text(label, callbackData('ttt', gameIdToHex(game.id), cell, game.version));
    if (cell % 3 === 2) keyboard.row();
  });
  if (outcome(game.state) || game.status === 'expired') {
    keyboard.text('🔁 Rematch', rematchData(PREFIX, game));
  }
  return keyboard;
}
