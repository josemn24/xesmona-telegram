// The throw in the chat: one button per hand, then a rematch once the game is over. The data
// carries the throw number, not the game version (ADR 0014): the other player's choice bumps
// the version, and that must not make this player's tap stale.
import { gameIdToHex } from '@xesmona/games/api';
import { HANDS, outcome, type Hand, type State } from '@xesmona/games/rock-paper-scissors';
import { InlineKeyboard } from 'grammy';
import { callbackData } from '../games/callback';
import { rematchData } from '../games/invitations';
import type { Game } from '../games/model';

/** Starts rock, paper, scissors' callback_data: `rpj`, `rpb`, `rpl`, `rpi`, `rpr`, and `rpm` for hands. */
export const PREFIX = 'rp';

export const HAND_EMOJI: Record<Hand, string> = { rock: '✊', paper: '✋', scissors: '✌️' };
const HAND_LABELS: Record<Hand, string> = { rock: 'Rock', paper: 'Paper', scissors: 'Scissors' };

export function throwKeyboard(game: Game<State>): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  if (outcome(game.state) || game.status === 'expired') {
    return keyboard.text('🔁 Rematch', rematchData(PREFIX, game));
  }
  HANDS.forEach((hand, index) => {
    keyboard.text(
      `${HAND_EMOJI[hand]} ${HAND_LABELS[hand]}`,
      callbackData('rpm', gameIdToHex(game.id), index, game.state.attempt),
    );
  });
  return keyboard;
}
