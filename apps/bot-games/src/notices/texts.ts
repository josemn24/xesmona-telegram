// Turn notice texts (ADR 0018), sent with `parse_mode: 'HTML'`. User-facing texts in English.
import type { MentionUser } from './store';

export const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** A mention that notifies the user: their @username, or a link to their id with their name. */
export const mention = (user: MentionUser) =>
  user.username
    ? `@${user.username}`
    : `<a href="tg://user?id=${user.id}">${escapeHtml(user.firstName)}</a>`;

/** What the awaited players are asked to do, when the game doesn't say otherwise. */
export const DEFAULT_NOTICE_PHRASE = "it's your turn";

export const OPEN_GAME_BUTTON = '🎮 Open game';

/**
 * A competitive lobby's notice to its creator (ADR 0019): "@ana, Ben joined your competitive
 * game of Walls: open it and tap Ready within 2 min." `setup`: the game's setup is its lobby
 * (Sink the Fleet), so the creator places their fleet instead.
 */
export function lobbyNoticeText(input: {
  gameName: string;
  user: MentionUser;
  joinedName: string;
  setup: boolean;
}): string {
  const action = input.setup ? 'place your fleet' : 'tap Ready';
  return (
    `${mention(input.user)}, ${escapeHtml(input.joinedName)} joined your competitive game of ` +
    `${escapeHtml(input.gameName)}: open it and ${action} within 2 min.`
  );
}

/**
 * "@ana, it's your turn in Walls." At the start of the game, who joined: "@ana, Bruno joined:
 * it's your turn in Four in a row."
 */
export function noticeText(input: {
  gameName: string;
  users: readonly MentionUser[];
  phrase: string;
  joinedName?: string | undefined;
}): string {
  const joined = input.joinedName ? `${escapeHtml(input.joinedName)} joined: ` : '';
  return (
    `${input.users.map(mention).join(', ')}, ${joined}${escapeHtml(input.phrase)} ` +
    `in ${escapeHtml(input.gameName)}.`
  );
}
