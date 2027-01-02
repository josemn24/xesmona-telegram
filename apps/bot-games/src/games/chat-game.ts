// What a game tells the bot about itself to be offered in chats, and what that says about its
// bot levels. Each game describes itself with one `ChatGame` (src/catalog.ts lists them).
import type { Db } from '@xesmona/contracts';
import {
  BOT_LEVELS,
  type BotLevel,
  type GameEngine,
  type Seat,
  type TurnState,
} from '@xesmona/games';
import type { Bot } from 'grammy';
import type { Game } from './model';
import type { GameView } from './render';

/** A game the bot offers in chats. */
export interface ChatGame<State extends TurnState> {
  engine: GameEngine<State, unknown, string>;
  /** In texts: "… wants to play <name>". */
  name: string;
  /** The command that posts an invitation, without the slash. */
  command: string;
  /** Other commands that do the same; texts only mention `command`. */
  aliases?: readonly string[];
  /** Starts every callback_data of the game (ADR 0006): `<prefix>j:…`, `<prefix>r:…`. */
  prefix: string;
  /** The chat message of a started game. A Mini App game's needs the Mini App URL. */
  play:
    | { miniApp: false; view(game: Game<State>): GameView }
    | { miniApp: true; view(game: Game<State>, miniAppUrl: string): GameView };
  /** The bot levels offered, all of them by default. With one, "Play vs bot" starts at once. */
  botLevels?: readonly BotLevel[];
  /** Callbacks only this game has (tic-tac-toe's moves). */
  register?(bot: Bot, db: Db): void;
  /**
   * What a turn notice asks `seats` to do, when it isn't "it's your turn" (ADR 0018): Sink the
   * Fleet's setup asks them to place their fleet.
   */
  noticePhrase?(state: State, seats: readonly Seat[]): string | undefined;
  /**
   * What a competitive lobby waits for in a game whose setup is its lobby: "Waiting for both
   * players to <setupLobby>". Sink the Fleet: "place their fleets".
   */
  setupLobby?: string;
}

/** What the keyboards need to know about a game. */
export type Buttons = Pick<ChatGame<TurnState>, 'prefix' | 'botLevels'> & {
  engine: { type: string; chooseMove?: unknown };
};

/** Games without `chooseMove` have no bot: nobody can start one vs bot (ADR 0012). */
export const hasBot = (game: Buttons) => game.engine.chooseMove !== undefined;

export const botLevelsOf = (game: Pick<Buttons, 'botLevels'>) => game.botLevels ?? BOT_LEVELS;

/** The level when the game offers only one: there is nothing to pick. */
export const singleLevel = (game: Pick<Buttons, 'botLevels'>): BotLevel | undefined => {
  const levels = botLevelsOf(game);
  return levels.length === 1 ? levels[0] : undefined;
};
