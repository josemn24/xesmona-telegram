// Inline mode (`@bot wall` in any chat): which games a query asks for, and each game's result.
import type { TurnState } from '@xesmona/games';
import type { InlineQueryResult } from 'grammy/types';
import type { ChatGame } from './chat-game';
import { inlineInvitationKeyboard } from './keyboards';
import { commandTip, inlineTexts, invitationText } from './texts';
import { chatView } from './views';

/** Lowercase words without accents: "Rock, paper, scissors" → ["rock", "paper", "scissors"]. */
const words = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Whether the text typed after @bot asks for this game: every word typed starts a word of its
 * name or one of its commands ("wall" finds Walls and Wall Race, "three" finds tic-tac-toe). An
 * empty query matches every game.
 */
export function matchesInlineQuery(
  game: Pick<ChatGame<TurnState>, 'name' | 'command' | 'aliases'>,
  query: string,
): boolean {
  const known = words([game.name, game.command, ...(game.aliases ?? [])].join(' '));
  return words(query).every((typed) => known.some((word) => word.startsWith(typed)));
}

/**
 * Whether the text typed after @bot is exactly one of the game's commands ("fleet", "/fleet"):
 * the inline twin of sending the command, which finds a game that isn't announced (ADR 0025).
 */
export function isCommandQuery(
  game: Pick<ChatGame<TurnState>, 'command' | 'aliases'>,
  query: string,
): boolean {
  const typed = query.trim().toLowerCase().replace(/^\//, '');
  return [game.command, ...(game.aliases ?? [])].includes(typed);
}

/**
 * The game's entry in the bot's inline results; none when it can't be played here. One per game:
 * the message offers "Play vs bot" when available. `chatType` is where the query comes from
 * (`inline_query.chat_type`): asked from a group, a Mini App game's challenge carries a tip to
 * use the command instead, since inline games get no turn reminders (ADR 0018).
 */
export function inlineResults<State extends TurnState>(
  game: ChatGame<State>,
  miniAppUrl: string | undefined,
  player: string,
  userId: number,
  chatType?: string,
): InlineQueryResult[] {
  if (!chatView(game, miniAppUrl)) return [];
  const texts = inlineTexts(game);
  const tip =
    game.play.miniApp && (chatType === 'group' || chatType === 'supergroup')
      ? commandTip(game)
      : undefined;
  return [
    {
      type: 'article',
      id: `${game.prefix}-challenge`,
      title: texts.title,
      description: tip ?? texts.description,
      input_message_content: {
        message_text: invitationText(game, player) + (tip ? `\n\n${tip}` : ''),
      },
      reply_markup: inlineInvitationKeyboard(game, userId),
    },
  ];
}
