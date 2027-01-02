// Cap Golf: invited to in the chat, played in the Mini App (docs/games/cap-golf.md).
import { BOT_LEVEL_NAMES, other, startingSeat, type Seat } from '@xesmona/games';
import { SHOT_LIMIT, ballOf, capGolf, isHoled, type State } from '@xesmona/games/cap-golf';
import type { ChatGame } from '../games/chat-game';
import { miniAppGameKeyboard } from '../games/keyboards';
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
    return `${title}\n\nHit your ball with your cap. The first ball in the hole wins.`;
  const holed = [first, second].filter((seat) => isHoled(game.state, seat));
  // A ball that was already in before the last shot went in one earlier: that shot was the reply.
  const replied = holed.length === 1 && game.state.last?.before[ballOf(holed[0]!)] === null;
  const shots = game.state.shots - (replied ? 1 : 0);
  const how =
    holed.length === 2
      ? 'Both balls went in.'
      : holed.length === 1
        ? `${mark(holed[0]!)} The ball went in after ${shots} ${shots === 1 ? 'shot' : 'shots'}.`
        : `No ball went in after ${SHOT_LIMIT} shots each, so the nearest one decides.`;
  const result =
    game.winnerSeat === null
      ? 'Draw! 🤝'
      : player(game.winnerSeat)?.kind === 'bot'
        ? 'The bot wins! 🤖'
        : `${name(game.winnerSeat)} wins! 🎉`;
  return `${title}\n\n${how}\n${result}`;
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
