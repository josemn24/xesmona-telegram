// The games the bot offers. The bot's commands, inline results and /start text, the render
// worker's views and the Mini App routes are all built from these lists: a new game is one entry.
import type { BotEnv } from '@xesmona/contracts';
import type { TurnState } from '@xesmona/games';
import { fourInARowGame } from './four-in-a-row/game';
import { chatView, type ChatGame } from './games/invitations';
import type { GameViews } from './games/render';
import type { Game } from './games/store';
import { ticTacToeGame } from './tic-tac-toe/game';
import { wallsGame } from './walls/game';

/** Games offered in chats: the commands, inline results and /start text come from this list. */
export const CHAT_GAMES: readonly ChatGame<TurnState>[] = [ticTacToeGame, fourInARowGame];

/**
 * Built but not offered yet: only the Mini App API and the render worker know them, so nothing
 * in a chat leads to them. Walls moves to CHAT_GAMES with its Mini App screen (Phase 4, step G).
 */
const UNRELEASED_GAMES: readonly ChatGame<TurnState>[] = [wallsGame];

/** Every game the server can store and play. */
export const ALL_GAMES: readonly ChatGame<TurnState>[] = [...CHAT_GAMES, ...UNRELEASED_GAMES];

/** Games played in the Mini App: each gets its routes at /api/games/<type>. */
export const MINIAPP_GAMES = ALL_GAMES.filter((game) => game.play.miniApp).map(
  (game) => game.engine,
);

/** How the render worker shows each game type; undefined when it can't be played here. */
export function gameViews({ MINIAPP_URL: miniAppUrl }: BotEnv): GameViews {
  return Object.fromEntries(
    ALL_GAMES.map((game) => {
      const view = chatView(game, miniAppUrl);
      // The store keeps states as the engine's JSON, so a game of this type has its State.
      return [
        game.engine.type,
        view && ((loaded: Game<unknown>) => view(loaded as Game<TurnState>)),
      ];
    }),
  );
}
