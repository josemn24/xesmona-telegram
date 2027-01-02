// Rock, paper, scissors hands in the chat (ADR 0014). Both players choose at the same time, so
// a tap is checked against the throw number, not the game version, and a save that loses the
// race to the other player's choice is retried on the fresh game.
import type { Db } from '@xesmona/contracts';
import { gameIdFromHex } from '@xesmona/games/api';
import {
  HANDS,
  rockPaperScissors,
  type MoveError,
  type State,
} from '@xesmona/games/rock-paper-scissors';
import type { Bot } from 'grammy';
import { alert, match, onCallback, toast } from '../games/callback';
import { answerAfterCommit } from '../games/messages';
import { renderGame } from '../games/render';
import { humanSeat } from '../games/model';
import { findGame, turnStore } from '../games/store';
import { MESSAGES as SHARED } from '../games/texts';
import { playTurn, retryStale } from '../games/turns';
import { HAND_EMOJI } from './keyboard';
import { throwView } from './text';

const MESSAGES = {
  chooseAgain: 'It was a tie: choose again.',
  over: 'The game is over.',
} as const;

const MOVE_ERRORS: Record<MoveError, string> = {
  already_chosen: 'You already chose.',
  finished: MESSAGES.over,
  invalid_hand: SHARED.stale,
};

/** The hand buttons (`rpm:<game>:<hand>:<attempt>`). */
export function registerMoves(bot: Bot, db: Db): void {
  const store = turnStore(db);

  onCallback(bot, rockPaperScissors.type, /^rpm:([0-9a-f]{32}):([012]):(\d+)$/, async (ctx) => {
    const id = gameIdFromHex(match(ctx, 1));
    const hand = HANDS[Number(match(ctx, 2))];
    const attempt = Number(match(ctx, 3));
    if (!hand) return toast(ctx, SHARED.stale);

    const answer = await retryStale(async () => {
      const game = await findGame<State>(db, rockPaperScissors.type, id);
      if (!game) return toast(ctx, SHARED.gone);
      const seat = humanSeat(game, ctx.from.id);
      // Alert (modal) for outsiders, toast for players (ADR 0006).
      if (seat === undefined) return alert(ctx, SHARED.notPlayer);
      if (game.status !== 'playing') return toast(ctx, MESSAGES.over);
      // A tie started a new throw since this button was drawn.
      if (attempt !== game.state.attempt) return toast(ctx, MESSAGES.chooseAgain);

      // Vs bot, the bot's hand is saved with the player's, so the message is edited once.
      const turn = await playTurn(
        store,
        rockPaperScissors,
        game,
        seat,
        rockPaperScissors.encodeMove(hand),
      );
      if (turn.ok) {
        // Toasts are seen only by the player who tapped, so the hand stays hidden.
        await answerAfterCommit(ctx, `You chose ${HAND_EMOJI[hand]}`);
        return renderGame(ctx.api, db, turn.game, throwView(turn.game));
      }
      // The other player saved first: try again on the game as it is now.
      if (turn.error === 'stale') return 'stale';
      return toast(ctx, turn.reason ? MOVE_ERRORS[turn.reason] : SHARED.stale);
    });
    if (answer === 'stale') return toast(ctx, SHARED.stale);
  });
}
