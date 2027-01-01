import { BOT_LEVEL_NAMES, other, startingSeat, type Seat } from '@xesmona/games';
import { caps, isSetup, type State } from '@xesmona/games/caps';
import type { ChatGame } from '../games/chat-game';
import { miniAppGameKeyboard } from '../games/keyboards';
import type { Game } from '../games/model';

const prefix = 'cf';
const mark = (seat: Seat) => (seat === 0 ? '🔵' : '🟠');

export function gameText(game: Game<State>) {
  const player = (seat: Seat) => game.players.find((p) => p.seat === seat);
  const name = (seat: Seat) => {
    const p = player(seat);
    const level = p?.kind === 'bot' && game.botLevel ? ` (${BOT_LEVEL_NAMES[game.botLevel]})` : '';
    return (p?.displayName ?? '…') + level;
  };
  const first = startingSeat(game.round),
    second = other(first);
  const title = `Cap Football${game.round ? ` · round ${game.round + 1}` : ''}\n${mark(first)} ${name(first)} vs ${mark(second)} ${name(second)}`;
  if (game.status === 'expired') return title + '\n\nThis game expired: nobody played for a week.';
  // The chat never says who chose which formation: they are revealed at the kick-off (ADR 0023).
  if (game.status !== 'finished' && isSetup(game.state))
    return title + '\n\nBoth players choose a formation, then first to 2 goals · 60 shots max.';
  if (game.status !== 'finished')
    return title + '\n\nFirst to 2 goals · 60 shots max\nPull a cap back and release to shoot.';
  const tally = `${mark(first)} ${game.state.score[first]} – ${game.state.score[second]} ${mark(second)}`;
  const result =
    game.winnerSeat === null
      ? 'Draw! 🤝'
      : player(game.winnerSeat)?.kind === 'bot'
        ? 'The bot wins! 🤖'
        : `${name(game.winnerSeat)} wins! 🎉`;
  return `${title}\n\n${tally}\n${result}`;
}
export const capsGame: ChatGame<State> = {
  engine: caps,
  name: 'Cap Football',
  command: 'caps',
  prefix,
  play: {
    miniApp: true,
    view: (game, url) => ({
      text: gameText(game),
      keyboard: miniAppGameKeyboard(prefix, game, url),
    }),
  },
  noticePhrase: (state, seats) =>
    isSetup(state) ? `choose your formation${seats.length > 1 ? 's' : ''}` : undefined,
  setupLobby: 'choose their formations',
};
