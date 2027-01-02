// The games the bot offers. The bot's commands, inline results and /start text, the render
// worker's views and the Mini App routes are all built from this list: a new game is one entry.
import type { BotEnv } from '@xesmona/contracts';
import type { TurnState } from '@xesmona/games';
import { capGolfGame } from './cap-golf/game';
import { capSumoGame } from './cap-sumo/game';
import { capsGame } from './caps/game';
import { chessGame } from './chess/game';
import { dotsAndBoxesGame } from './dots-and-boxes/game';
import { fiveInARowGame } from './five-in-a-row/game';
import { fleetGame } from './fleet/game';
import { fourInARowGame } from './four-in-a-row/game';
import type { ChatGame } from './games/chat-game';
import { chatView } from './games/views';
import type { GameViews } from './games/render';
import type { Game } from './games/model';
import { rockPaperScissorsGame } from './rock-paper-scissors/game';
import { ticTacToeGame } from './tic-tac-toe/game';
import { wallRaceGame } from './wall-race/game';
import { wallsGame } from './walls/game';

export const CHAT_GAMES: readonly ChatGame<TurnState>[] = [
  ticTacToeGame,
  fourInARowGame,
  wallsGame,
  wallRaceGame,
  rockPaperScissorsGame,
  dotsAndBoxesGame,
  fleetGame,
  capsGame,
  capSumoGame,
  capGolfGame,
  chessGame,
  fiveInARowGame,
];

/** The games that can be played here: a Mini App game needs the Mini App URL. */
export const availableGames = ({ MINIAPP_URL: miniAppUrl }: Pick<BotEnv, 'MINIAPP_URL'>) =>
  CHAT_GAMES.filter((game) => chatView(game, miniAppUrl));

/**
 * The available games the bot shows in public (ADR 0025): the commands menu, /start, /help, the
 * group welcome and the inline results. `ANNOUNCED` lists their commands; unset, every game is
 * shown. The others are still played by their command. An unknown command in the list throws,
 * so a typo stops the server at start instead of hiding a game.
 */
export function announcedGames(config: Pick<BotEnv, 'MINIAPP_URL' | 'ANNOUNCED'>) {
  const available = availableGames(config);
  const { ANNOUNCED: announced } = config;
  if (!announced) return available;
  const known = CHAT_GAMES.map((game) => game.command);
  const unknown = announced.filter((command) => !known.includes(command));
  if (unknown.length > 0) {
    throw new Error(
      `ANNOUNCED lists unknown games (${unknown.join(', ')}); known: ${known.join(', ')}`,
    );
  }
  return available.filter((game) => announced.includes(game.command));
}

/** Games played in the Mini App: each gets its routes at /api/games/<type>. */
export const MINIAPP_GAMES = CHAT_GAMES.filter((game) => game.play.miniApp).map(
  (game) => game.engine,
);

/** How the render worker shows each game type; undefined when it can't be played here. */
export function gameViews({ MINIAPP_URL: miniAppUrl }: BotEnv): GameViews {
  return Object.fromEntries(
    CHAT_GAMES.map((game) => {
      const view = chatView(game, miniAppUrl);
      // The store keeps states as the engine's JSON, so a game of this type has its State.
      return [
        game.engine.type,
        view && ((loaded: Game<unknown>) => view(loaded as Game<TurnState>)),
      ];
    }),
  );
}
