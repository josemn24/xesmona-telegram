// The game model shared by every game type, the chat handlers and the Mini App API: what a game
// is, independent of how it's stored (./store maps it to and from the database).
import type { BotLevel, JsonObject, Mode, Seat } from '@xesmona/games';

export const BOT_PLAYER_NAME = '🤖 Bot';

export interface Player {
  seat: Seat;
  kind: 'human' | 'bot';
  telegramUserId: number | null;
  displayName: string;
}

/**
 * Where the game's message lives: a chat message or an inline message (ADR 0006). Inline
 * messages carry the chat_instance, which groups them by chat for rate limits (ADR 0008).
 */
export type MessageRef =
  | { chatId: number; messageId: number; threadId: number | null }
  | { inlineMessageId: string; chatInstance: string | null };

export type GameStatus = 'waiting' | 'playing' | 'finished' | 'expired';

export interface Game<State> {
  id: string;
  gameType: string;
  mode: Mode | null;
  botLevel: BotLevel | null;
  status: GameStatus;
  state: State;
  version: number;
  /** The version the chat message is known to show (ADR 0010). */
  renderedVersion: number | null;
  round: number;
  result: 'win' | 'draw' | null;
  winnerSeat: Seat | null;
  createdBy: number;
  players: Player[];
  message: MessageRef | null;
}

export type NewPlayer = Omit<Player, 'telegramUserId'> & { telegramUserId?: number };

/** A move as stored in `game_moves.move` (the engine's `encodeMove`). */
export interface SavedMove {
  seat: Seat;
  move: JsonObject;
}

export function displayName(user: {
  first_name: string;
  username?: string | null | undefined;
}): string {
  return user.username ? `@${user.username}` : user.first_name;
}

/** The seat of a Telegram user in the game, if they play it. */
export const humanSeat = (game: Game<unknown>, userId: number): Seat | undefined =>
  game.players.find((p) => p.kind === 'human' && p.telegramUserId === userId)?.seat;
