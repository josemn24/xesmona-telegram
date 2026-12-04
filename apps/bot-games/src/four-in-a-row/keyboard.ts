// Four in a row's message in the chat once the game has started: open it in the Mini App, with
// a `url` button and the direct link (ADR 0007), and a rematch once it's over. Invitation
// buttons are shared (games/invitations.ts).
import { gameIdToHex } from '@xesmona/games/api';
import type { State } from '@xesmona/games/four-in-a-row';
import { InlineKeyboard } from 'grammy';
import { rematchData } from '../games/invitations';
import type { Game } from '../games/store';

/** Starts Four in a row's callback_data: `c4j`, `c4l`, `c4i`, `c4r`. */
export const PREFIX = 'c4';

/** Direct link that opens this game in the Mini App (`startapp` = game id, ADR 0007). */
export const gameLink = (miniAppUrl: string, gameId: string) =>
  `${miniAppUrl}?startapp=${gameIdToHex(gameId)}`;

/** A started game: open it in the Mini App; once finished or expired, also a rematch. */
export function gameKeyboard(game: Game<State>, miniAppUrl: string): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const over = game.status === 'finished' || game.status === 'expired';
  if (over) keyboard.text('🔁 Rematch', rematchData(PREFIX, game)).row();
  return keyboard.url(over ? '🎮 See the board' : '🎮 Open game', gameLink(miniAppUrl, game.id));
}
