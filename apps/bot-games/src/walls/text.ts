// User-facing texts (English for now; i18n will use Telegram's language_code), for every game
// played by Walls' rules: Walls and Wall Race.
import { BOT_LEVEL_NAMES, startingSeat, type Seat } from '@xesmona/games';
import type { State } from '@xesmona/games/walls';
import { miniAppGameKeyboard } from '../games/invitations';
import type { GameView } from '../games/render';
import type { Game } from '../games/store';
import { PREFIX } from './keyboard';

/** Pawn colours by seat, as in the Mini App: light for seat 0, dark for seat 1. */
export const pawnOf = (seat: Seat) => (seat === 0 ? '⚪' : '⚫');

interface Texts {
  /** The message's first line. */
  name: string;
  /** Starts every callback_data of the game. */
  prefix: string;
  /** What follows a human winner's name: "wins!", "wins the race!". */
  wins: string;
}

/** The game message in the chat: players, whose turn it is or the result. */
export function wallsGameText({ name, wins }: Texts, game: Game<State>): string {
  const starting = startingSeat(game.mode ?? 'pvp', game.round);
  const label = (seat: Seat) => {
    const player = game.players.find((p) => p.seat === seat);
    const playerName = player?.displayName ?? '…';
    const level =
      player?.kind === 'bot' && game.botLevel ? ` (${BOT_LEVEL_NAMES[game.botLevel]})` : '';
    return `${pawnOf(seat)} ${playerName}${level}`;
  };
  const round = game.round > 0 ? ` · round ${game.round + 1}` : '';
  const header = `${name}\n${label(starting)} vs ${label(starting === 0 ? 1 : 0)}${round}`;

  if (game.status === 'expired') return `${header}\n\nThis game expired: nobody played for a week.`;
  if (game.status === 'finished') {
    // Games played by Walls' rules have no draws.
    const winner = game.players.find((p) => p.seat === game.winnerSeat);
    return winner?.kind === 'bot'
      ? `${header}\n\n🏁 The bot wins! 🤖`
      : `${header}\n\n🏁 ${winner?.displayName ?? '?'} ${wins}`;
  }
  // Moves happen in the Mini App; the chat message isn't edited per move (ADR 0008).
  return `${header}\n\nThe game is on: open it to play.`;
}

/** The message of a started game: players, then the result, and the Mini App link. */
export const wallsGameView =
  (texts: Texts) =>
  (game: Game<State>, miniAppUrl: string): GameView => ({
    text: wallsGameText(texts, game),
    keyboard: miniAppGameKeyboard(texts.prefix, game, miniAppUrl),
  });

const WALLS_TEXTS: Texts = { name: 'Walls', prefix: PREFIX, wins: 'wins!' };

export const gameView = wallsGameView(WALLS_TEXTS);
