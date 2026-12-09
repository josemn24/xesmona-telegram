// User-facing texts shared by every game in the chat (English for now; i18n will use
// Telegram's language_code). Game-specific texts live with each game.

/** What the texts need to know about a game (a `ChatGame`). */
interface Described {
  name: string;
  command: string;
  engine: { chooseMove?: unknown };
  play: { miniApp: boolean };
  /** One level means there is nothing to pick (`ChatGame.botLevels`). */
  botLevels?: readonly unknown[];
}

const oneLevel = (game: Described) => game.botLevels?.length === 1;

const withBot = (game: Described) => game.engine.chooseMove !== undefined;

export const MESSAGES = {
  notPlayer: "You're not playing this game.",
  stale: 'The game changed, try again.',
  gone: 'This game no longer exists.',
  started: 'This game has already started.',
  notOver: 'The game is still on.',
  onlyCreator: 'Only the player who sent the invitation can choose this.',
  expired: 'This invitation expired: send a new one.',
  error: 'Something went wrong, try again.',
} as const;

export const ownGameText = (game: Described) =>
  withBot(game)
    ? 'You created this game: wait for someone to join, or play vs the bot.'
    : 'You created this game: wait for someone to join.';

export const invitationText = (game: Described, player: string) =>
  `${player} wants to play ${game.name}. Who's in?` +
  (withBot(game) ? '\n\nOr play against the bot.' : '');

export const levelText = (game: Described, player: string) =>
  `${player} is playing ${game.name} vs the bot.` + (oneLevel(game) ? '' : '\nPick a level:');

export const expiredInvitationText = (game: Described) =>
  `This ${game.name} invitation expired: nobody joined. Send /${game.command} for a new one.`;

export const noMiniAppText = (game: Described) =>
  `${game.name} is played in the Mini App, which is not set up for this bot yet.`;

/** The game's line in /start. */
export const startLine = (game: Described) =>
  `/${game.command}: ${game.name} ` +
  (game.play.miniApp
    ? 'in the Mini App'
    : `here${withBot(game) ? ', against a friend or against me' : ''}`);

/** Titles of the game's inline results. */
/**
 * Turn reminders only reach games started with their command in a group (ADR 0018): inline
 * invitations from a group carry this tip.
 */
export const commandTip = (game: Described) =>
  `Tip: send /${game.command} in this group to get turn reminders.`;

/** In /start, after the games: how to get turn reminders (ADR 0018). */
export const REMINDERS_LINE =
  "In a group, start a game with its command (/walls, /four…) and I'll tell players when it's " +
  'their turn.';

export const inlineTexts = (game: Described) => ({
  challengeTitle: `Challenge someone to ${game.name}`,
  challengeDescription: game.play.miniApp
    ? 'Played in the Mini App; anyone in this chat can join'
    : 'Anyone in this chat can join',
  vsBotTitle: `Play ${game.name} vs the bot`,
  vsBotDescription: oneLevel(game) ? 'Against the bot' : 'Easy, Normal or Hard',
});
