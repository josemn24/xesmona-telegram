// User-facing texts (English for now; i18n will use Telegram's language_code).
import { BOT_LEVEL_NAMES, startingSeat, type Seat } from '@xesmona/games';
import { stats, type State } from '@xesmona/games/fleet';
import { miniAppGameKeyboard } from '../games/invitations';
import type { GameView } from '../games/render';
import type { Game } from '../games/store';
import { PREFIX } from './keyboard';

const ships = (count: number) => `${count} ${count === 1 ? 'ship' : 'ships'}`;

/**
 * The game message in the chat: the players, then the result. It shows no board and no shots:
 * it is edited only when the game ends (ADR 0008), and the fleets are secret until then.
 */
export function gameText(game: Game<State>): string {
  const starting = startingSeat(game.mode ?? 'pvp', game.round);
  const second: Seat = starting === 0 ? 1 : 0;
  const name = (seat: Seat) => {
    const player = game.players.find((p) => p.seat === seat);
    const level =
      player?.kind === 'bot' && game.botLevel ? ` (${BOT_LEVEL_NAMES[game.botLevel]})` : '';
    return `${player?.displayName ?? '…'}${level}`;
  };
  const round = game.round > 0 ? ` · round ${game.round + 1}` : '';
  const header = `Sink the Fleet\n🚢 ${name(starting)} vs ${name(second)}${round}`;

  if (game.status === 'expired') return `${header}\n\nThis game expired: nobody played for a week.`;
  if (game.status === 'finished' && game.winnerSeat !== null) {
    const winner = game.winnerSeat;
    const loser: Seat = winner === 0 ? 1 : 0;
    const won = stats(game.state, winner);
    const lost = stats(game.state, loser);
    const bot = game.players.find((p) => p.seat === winner)?.kind === 'bot';
    const result = bot
      ? `The bot wins with ${ships(won.afloat)} afloat! 🤖`
      : `${name(winner)} wins with ${ships(won.afloat)} afloat! 🎉`;
    return `${header}\n\n${result}\nHits: ${won.hits}/${won.shots} vs ${lost.hits}/${lost.shots}`;
  }
  // Setup and shots happen in the Mini App; the chat message isn't edited per move (ADR 0008).
  return `${header}\n\nThe game is on: open it to play.`;
}

/** The message of a started game: players, then the result, and the Mini App link. */
export function gameView(game: Game<State>, miniAppUrl: string): GameView {
  return { text: gameText(game), keyboard: miniAppGameKeyboard(PREFIX, game, miniAppUrl) };
}
