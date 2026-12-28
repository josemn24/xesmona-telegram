// Cap Sumo: invited to in the chat, played in the Mini App (docs/games/cap-sumo.md).
import { other, startingSeat, type Seat } from '@xesmona/games';
import { capSumo, capsLeft, type State } from '@xesmona/games/cap-sumo';
import { miniAppGameKeyboard, type ChatGame } from '../games/invitations';
import type { Game } from '../games/model';

const prefix = 'cs';
const mark = (seat: Seat) => (seat === 0 ? '🔵' : '🟠');

export function gameText(game: Game<State>): string {
  const name = (seat: Seat) => game.players.find((p) => p.seat === seat)?.displayName ?? '…';
  const first = startingSeat(game.mode ?? 'pvp', game.round),
    second = other(first);
  const round = game.round ? ` · round ${game.round + 1}` : '';
  const title = `Cap Sumo${round}\n${mark(first)} ${name(first)} vs ${mark(second)} ${name(second)}`;
  if (game.status === 'expired') return `${title}\n\nThis game expired: nobody played for a week.`;
  if (game.status !== 'finished')
    return `${title}\n\nPush the other player's caps off the platform. It keeps shrinking!`;
  const left = (seat: Seat) => capsLeft(game.state.caps, seat);
  const tally = `Caps left: ${mark(first)} ${left(first)} – ${left(second)} ${mark(second)}`;
  const result = game.winnerSeat === null ? 'Draw! 🤝' : `${name(game.winnerSeat)} wins! 🎉`;
  return `${title}\n\n${tally}\n${result}`;
}

export const capSumoGame: ChatGame<State> = {
  engine: capSumo,
  name: 'Cap Sumo',
  command: 'sumo',
  prefix,
  play: {
    miniApp: true,
    view: (game, url) => ({
      text: gameText(game),
      keyboard: miniAppGameKeyboard(prefix, game, url),
    }),
  },
};
