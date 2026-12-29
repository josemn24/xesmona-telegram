// Cap Golf: invited to in the chat, played in the Mini App (docs/games/cap-golf.md).
import { BOT_LEVEL_NAMES, other, startingSeat, type Seat } from '@xesmona/games';
import { capGolf, totalOf, type State } from '@xesmona/games/cap-golf';
import { miniAppGameKeyboard, type ChatGame } from '../games/invitations';
import type { Game } from '../games/model';

const prefix = 'cg';
const mark = (seat: Seat) => (seat === 0 ? '🔵' : '🟠');

export function gameText(game: Game<State>): string {
  const player = (seat: Seat) => game.players.find((p) => p.seat === seat);
  const name = (seat: Seat) => {
    const p = player(seat);
    const level = p?.kind === 'bot' && game.botLevel ? ` (${BOT_LEVEL_NAMES[game.botLevel]})` : '';
    return (p?.displayName ?? '…') + level;
  };
  const first = startingSeat(game.round),
    second = other(first);
  const round = game.round ? ` · round ${game.round + 1}` : '';
  const title = `Cap Golf${round}\n${mark(first)} ${name(first)} vs ${mark(second)} ${name(second)}`;
  if (game.status === 'expired') return `${title}\n\nThis game expired: nobody played for a week.`;
  if (game.status !== 'finished')
    return `${title}\n\nThree holes: get your cap in with the fewest shots.`;
  const shots = (seat: Seat) => totalOf(game.state, seat);
  const tally = `Shots: ${mark(first)} ${shots(first)} – ${shots(second)} ${mark(second)}`;
  const result =
    game.winnerSeat === null
      ? 'Draw! 🤝'
      : player(game.winnerSeat)?.kind === 'bot'
        ? 'The bot wins! 🤖'
        : `${name(game.winnerSeat)} wins! 🎉`;
  return `${title}\n\n${tally}\n${result}`;
}

export const capGolfGame: ChatGame<State> = {
  engine: capGolf,
  name: 'Cap Golf',
  command: 'golf',
  prefix,
  play: {
    miniApp: true,
    view: (game, url) => ({
      text: gameText(game),
      keyboard: miniAppGameKeyboard(prefix, game, url),
    }),
  },
};
