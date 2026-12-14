// The games the bot offers. The bot's commands, inline results and /start text, the render
// worker's views and the Mini App routes are all built from this list: a new game is one entry.
import type { BotEnv } from '@xesmona/contracts';
import type { TurnState } from '@xesmona/games';
import { capsGame } from './caps/game';
import { dotsAndBoxesGame } from './dots-and-boxes/game';
import { fleetGame } from './fleet/game';
import { fourInARowGame } from './four-in-a-row/game';
import { chatView, type ChatGame } from './games/invitations';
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
];

/** The games that can be played here: a Mini App game needs the Mini App URL. */
export const availableGames = ({ MINIAPP_URL: miniAppUrl }: Pick<BotEnv, 'MINIAPP_URL'>) =>
  CHAT_GAMES.filter((game) => chatView(game, miniAppUrl));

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
