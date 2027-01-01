// The buttons every game shares in the chat: the invitation's, the bot levels' and a started Mini
// App game's. Their data is `<prefix><action>:…` (ADR 0006); ./invitations handles the taps.
import { gameIdToHex } from '@xesmona/games/api';
import { timeControlFor } from '@xesmona/games/clock';
import { InlineKeyboard } from 'grammy';
import { LEVEL_CODES, LEVEL_LABELS, callbackData } from './callback';
import { botLevelsOf, hasBot, singleLevel, type Buttons } from './chat-game';
import type { Game } from './model';

/**
 * Competitive games are only for invitations posted by the command in a group (ADR 0019): the
 * same rule as `set_time_control` (a group chat's id is negative). Inline messages never are.
 */
export const inGroup = (game: Game<unknown>) =>
  game.message !== null && 'chatId' in game.message && game.message.chatId < 0;

/**
 * Waiting invitation from the game's command. `competitive` adds the button that switches the
 * mode (ADR 0019), for a game type that has a preset, on an invitation posted in a group.
 */
export function invitationKeyboard(
  game: Buttons,
  invitation: Game<unknown>,
  { competitive = false }: { competitive?: boolean } = {},
): InlineKeyboard {
  const id = gameIdToHex(invitation.id);
  const keyboard = new InlineKeyboard().text(
    '✋ Join',
    callbackData(`${game.prefix}j`, id, invitation.version),
  );
  if (hasBot(game)) {
    keyboard.text('🤖 Play vs bot', callbackData(`${game.prefix}b`, id, invitation.version));
  }
  if (competitive && timeControlFor(game.engine.type)) {
    keyboard
      .row()
      .text(
        invitation.clock ? '⏱ Casual' : '⏱ Competitive',
        callbackData(`${game.prefix}c`, id, invitation.version),
      );
  }
  return keyboard;
}

export function levelKeyboard(game: Buttons, invitation: Game<unknown>): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const level of botLevelsOf(game)) {
    keyboard.text(
      LEVEL_LABELS[level],
      callbackData(
        `${game.prefix}l`,
        gameIdToHex(invitation.id),
        LEVEL_CODES[level],
        invitation.version,
      ),
    );
  }
  return keyboard;
}

/**
 * Inline messages have no game until the first tap (ADR 0006), so their buttons carry the
 * creator's Telegram id instead of a game id.
 */
export function inlineInvitationKeyboard(game: Buttons, creatorId: number): InlineKeyboard {
  const keyboard = new InlineKeyboard().text(
    '✋ Join',
    callbackData(`${game.prefix}i`, 'j', creatorId),
  );
  if (!hasBot(game)) return keyboard;
  return keyboard.text('🤖 Play vs bot', callbackData(`${game.prefix}i`, 'b', creatorId));
}

export function inlineLevelKeyboard(game: Buttons, creatorId: number): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const single = singleLevel(game);
  if (single) {
    return keyboard.text(
      '🤖 Start',
      callbackData(`${game.prefix}i`, LEVEL_CODES[single], creatorId),
    );
  }
  for (const level of botLevelsOf(game)) {
    keyboard.text(
      LEVEL_LABELS[level],
      callbackData(`${game.prefix}i`, LEVEL_CODES[level], creatorId),
    );
  }
  return keyboard;
}

/** The rematch button's data, for a game's own end-of-game keyboard. */
export const rematchData = (prefix: string, game: Game<unknown>) =>
  callbackData(`${prefix}r`, gameIdToHex(game.id), game.version);

/** Direct link that opens a game in the Mini App (`startapp` = game id, ADR 0007). */
export const miniAppGameLink = (miniAppUrl: string, gameId: string) =>
  `${miniAppUrl}?startapp=${gameIdToHex(gameId)}`;

/**
 * A started Mini App game: open it in the Mini App; once finished or expired, also a rematch,
 * except for a competitive game, which has none (ADR 0019).
 */
export function miniAppGameKeyboard(
  prefix: string,
  game: Game<unknown>,
  miniAppUrl: string,
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const over = game.status === 'finished' || game.status === 'expired';
  if (over && !game.clock) keyboard.text('🔁 Rematch', rematchData(prefix, game)).row();
  return keyboard.url(
    over ? '🎮 See the board' : '🎮 Open game',
    miniAppGameLink(miniAppUrl, game.id),
  );
}
