// User-facing texts (English for now; i18n will use Telegram's language_code). A hand is only
// shown once both players have chosen: until then each player is "has chosen" or "choosing".
import { outcome, type Seat, type State } from '@xesmona/games/rock-paper-scissors';
import type { GameView } from '../games/render';
import type { Game } from '../games/store';
import { HAND_EMOJI, throwKeyboard } from './keyboard';

export function throwText(game: Game<State>): string {
  const name = (seat: Seat) => game.players.find((p) => p.seat === seat)?.displayName ?? '…';
  const round = game.round > 0 ? ` · round ${game.round + 1}` : '';
  const header = `✊✋✌️ ${name(0)} vs ${name(1)}${round}`;

  if (game.status === 'expired') return `${header}\n\nThis game expired: nobody played for a week.`;
  const { hands, tie } = game.state;
  const result = outcome(game.state);
  const [first, second] = hands;
  if (result && result !== 'draw' && first && second) {
    const shown = `${name(0)} ${HAND_EMOJI[first]} vs ${HAND_EMOJI[second]} ${name(1)}`;
    const winner = game.players.find((p) => p.seat === result.winner);
    const line =
      winner?.kind === 'bot' ? 'The bot wins! 🤖' : `${winner?.displayName ?? '?'} wins! 🎉`;
    return `${header}\n\n${shown}\n${line}`;
  }
  const status = ([0, 1] as const)
    .map((seat) => `${hands[seat] === null ? '⏳' : '✅'} ${name(seat)}`)
    .join('\n');
  const tieLine = tie ? `Tie! Both chose ${HAND_EMOJI[tie]}. Choose again.\n\n` : '';
  return `${header}\n\n${tieLine}${status}`;
}

/** The message of a started game: who has chosen, then both hands and the winner. */
export function throwView(game: Game<State>): GameView {
  return { text: throwText(game), keyboard: throwKeyboard(game) };
}
