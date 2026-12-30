// User-facing texts shared by every game in the chat (English for now; i18n will use
// Telegram's language_code). Game-specific texts live with each game.
import { formatTimeControl, timeControlFor, type ClockSnapshot } from '@xesmona/games/clock';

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
  noRematch: 'Competitive games have no rematch: send the command again for a new one.',
} as const;

// --- Competitive mode (ADR 0019) --------------------------------------------------------

/** "⏱ Competitive · 5+3": on the invitation, the lobby and the game in play. */
export const competitiveLine = (preset: string) => `⏱ Competitive · ${preset}`;

/** Lobbies last 2 minutes (`join_game` in supabase/schemas/20_functions.sql). */
const LOBBY_MINUTES = 2;

/**
 * What a competitive lobby waits for: both players' "Ready", or for a game whose setup is its
 * lobby, what its setup asks of them (Sink the Fleet: "place their fleets").
 */
export const lobbyLine = (setup: string | null) =>
  `Waiting for both players to ${setup ?? 'be ready'} · ${LOBBY_MINUTES} min`;

/** The end of a competitive game: there is no rematch, so the command starts another. */
/** A competitive game's message while it waits in its lobby. */
export const lobbyText = (
  game: Described,
  preset: string,
  players: readonly [string, string],
  setup: string | null,
) =>
  `${game.name} · ${competitiveLine(preset)}\n${players[0]} vs ${players[1]}\n\n${lobbyLine(setup)}`;

export const playAgainHint = (game: Described) => `Start another with /${game.command}.`;

export const wonOnTimeText = (winner: string) => `⏱ ${winner} won on time.`;

/**
 * The competitive invitation's rule where running out of time gives the opponent a goal
 * (ADR 0024), so players know it before they join. Only for a preset that adds time: chess' adds
 * none, and there running out of time ends the game (ADR 0026).
 */
export const timeoutRuleLine = (bonusMs: number) =>
  `Out of time: a goal for the opponent, then +${bonusMs / 1000} s each.`;

/** Where running out of time gives the opponent a goal (ADR 0024), and that goal decided it. */
export const decidedOnTimeText = '⏱ The deciding goal came from a timeout.';

export const cancelledText = (game: Described) =>
  `Not started: a player wasn't ready. ${playAgainHint(game)}`;

export const ownGameText = (game: Described) =>
  withBot(game)
    ? 'You created this game: wait for someone to join, or play vs the bot.'
    : 'You created this game: wait for someone to join.';

/** `clock` is set on a competitive invitation (ADR 0019): it shows the preset. */
export const invitationText = (
  game: Described,
  player: string,
  clock?: Pick<ClockSnapshot, 'timeControl'> | null,
) =>
  `${player} wants to play ${game.name}. Who's in?` +
  (clock ? `\n${competitiveLine(formatTimeControl(clock.timeControl))}` : '') +
  (clock?.timeControl.timeoutBonusMs
    ? `\n${timeoutRuleLine(clock.timeControl.timeoutBonusMs)}`
    : '') +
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

/**
 * Turn reminders only reach games started with their command in a group (ADR 0018): inline
 * invitations from a group carry this tip.
 */
export const commandTip = (game: Described) =>
  `Tip: send /${game.command} in this group to get turn reminders.`;

/**
 * In /start and /help: how to get turn reminders (ADR 0018), with the commands of the Mini App
 * games given (two at most, as examples). Empty when none of them is a Mini App game.
 */
export const remindersLine = (games: readonly Described[]) => {
  const commands = games.filter((game) => game.play.miniApp).map((game) => `/${game.command}`);
  if (commands.length === 0) return '';
  const examples = commands.slice(0, 2).join(', ') + (commands.length > 2 ? '…' : '');
  return (
    `In a group, start a game with its command (${examples}) and I'll tell players when it's ` +
    'their turn.'
  );
};

// Names are written for mid-sentence use ("tic-tac-toe"): capitalize them as a title.
const titleOf = (game: Described) => game.name.charAt(0).toUpperCase() + game.name.slice(1);

/** Title and description of the game's inline result. */
export const inlineTexts = (game: Described) => ({
  title: titleOf(game),
  description: withBot(game) ? 'Challenge someone or play vs the bot' : 'Challenge someone',
});

// --- Onboarding: commands menu, /start, /help, group welcome --------------------------------

/** The game's entry in the commands menu: "Tic-tac-toe in the chat". */
export const commandDescription = (game: Described) =>
  `${titleOf(game)} ${game.play.miniApp ? 'in the Mini App' : 'in the chat'}`;

export const START_DESCRIPTION = 'Welcome and games';
export const HELP_DESCRIPTION = 'How to play';

/** /start: the games available here and where to go next. */
export const startText = (games: readonly Described[], username: string) =>
  "Hi! I'm the Xesmona games bot.\n\n" +
  games.map((game) => `${startLine(game)}\n`).join('') +
  `Or type @${username} in any chat to send a game there.` +
  (remindersLine(games) && `\n\n${remindersLine(games)}`) +
  '\n\nSend /help to learn how to play.';

/** A game as /help needs it: its type says whether it has a competitive mode (ADR 0019). */
type Helped = Described & { engine: { type: string } };

/** /help: every way to start a game, and the modes, for the games available here. */
export const helpText = (games: readonly Helped[], username: string) => {
  const commands = games.map((game) => `/${game.command}`).join(', ');
  const sections = [
    `In a group: add me, send a game's command (${commands}) and someone taps ✋ Join.`,
    `In any chat, even without me: type @${username} and pick a game.`,
  ];
  for (const game of games.filter((game) => !withBot(game))) {
    sections.push(
      `${game.name} needs two players. Send /${game.command} in private to invite a friend.`,
    );
  }
  if (games.some(withBot)) {
    sections.push('Against me: tap 🤖 Play vs bot on your invitation and pick a level.');
  }
  const reminders = remindersLine(games);
  if (reminders) sections.push(reminders);
  if (games.some((game) => timeControlFor(game.engine.type))) {
    sections.push(
      'Competitive mode: in a group, tap ⏱ Competitive on your invitation before anyone joins. ' +
        'Each player has a clock, and there is no rematch.',
    );
  }
  return `How to play\n\n${sections.join('\n\n')}`;
};

/** Sent once when the bot is added to a group. */
export const groupWelcomeText = (games: readonly Described[]) =>
  `Hi! Start a game with its command: ${games.map((game) => `/${game.command}`).join(', ')}.\n` +
  'Send /help for more.';

/** The answer to anything else written to the bot in private. */
/** `/admin`'s answer to an admin (ADR 0020). */
export const ADMIN_PANEL_TEXT = 'Usage metrics of the bot, for admins only.';

export const PRIVATE_FALLBACK_TEXT = 'I play games in chats. Send /help to see how.';
