// Which games the bot has: how each shows in its chat message, and which are played in the Mini
// App. Shared by the render worker (src/index.ts) and the Mini App API (src/api).
import type { BotEnv } from '@xesmona/contracts';
import type { GameEngine, TurnState } from '@xesmona/games';
import { fourInARow, type State as FourState } from '@xesmona/games/four-in-a-row';
import { ticTacToe, type State as TicTacToeState } from '@xesmona/games/tic-tac-toe';
import { gameView as fourInARowView } from './four-in-a-row/text';
import type { GameViews } from './games/render';
import type { Game } from './games/store';
import { gameView as ticTacToeView } from './tic-tac-toe/text';

/** Games played in the Mini App: each gets its routes at /api/games/<type>. */
export const MINIAPP_GAMES: readonly GameEngine<TurnState, unknown, string>[] = [fourInARow];

/** How the render worker shows each game type (the store keeps states as engine JSON). */
export function gameViews({ MINIAPP_URL: miniAppUrl }: BotEnv): GameViews {
  return {
    [ticTacToe.type]: (game) => ticTacToeView(game as Game<TicTacToeState>),
    [fourInARow.type]: miniAppUrl
      ? (game) => fourInARowView(game as Game<FourState>, miniAppUrl)
      : undefined,
  };
}
