// Tic-tac-toe moves in the chat (ADR 0005, ADR 0006). The invitation lifecycle is shared by
// every game (games/invitations.ts); only tic-tac-toe is played on the chat message itself.
import type { Db } from '@xesmona/contracts';
import { gameIdFromHex } from '@xesmona/games/api';
import { ticTacToe, type MoveError, type State } from '@xesmona/games/tic-tac-toe';
import type { Bot } from 'grammy';
import { alert, match, onCallback, toast, type CallbackCtx } from '../games/callback';
import { answerAfterCommit, redrawIfBehind } from '../games/messages';
import { renderGame } from '../games/render';
import { humanSeat, type Game } from '../games/model';
import { findGame, turnStore } from '../games/store';
import { MESSAGES as SHARED } from '../games/texts';
import { playTurn, type TurnError } from '../games/turns';
import { boardView } from './text';

const MESSAGES = {
  // "Board" rather than the shared "game": the board is what the player taps.
  stale: 'The board changed, try again.',
  over: 'The game is over.',
} as const;

const MOVE_ERRORS: Record<MoveError, string> = {
  not_your_turn: "It's not your turn.",
  occupied: 'That cell is taken.',
  finished: MESSAGES.over,
  invalid_cell: MESSAGES.stale,
};

/** The toast for a refused move. */
function refusalText(turn: { error: TurnError; reason?: MoveError | undefined }): string {
  if (turn.error === 'not_playing') return MESSAGES.over;
  return turn.reason ? MOVE_ERRORS[turn.reason] : MESSAGES.stale;
}

/** The move buttons (`ttt:<game>:<cell>:<version>`). */
export function registerMoves(bot: Bot, db: Db): void {
  const store = turnStore(db);

  /** A tap on an old version; redraws the message if it fell behind the game. */
  async function stale(ctx: CallbackCtx, game: Game<State>) {
    await redrawIfBehind(db, game);
    return toast(ctx, MESSAGES.stale);
  }

  onCallback(bot, ticTacToe.type, /^ttt:([0-9a-f]{32}):(\d):(\d+)$/, async (ctx) => {
    const game = await findGame<State>(db, ticTacToe.type, gameIdFromHex(match(ctx, 1)));
    if (!game) return toast(ctx, SHARED.gone);
    const seat = humanSeat(game, ctx.from.id);
    // Alert (modal) for outsiders, toast for players (ADR 0006).
    if (seat === undefined) return alert(ctx, SHARED.notPlayer);
    if (Number(match(ctx, 3)) !== game.version) return stale(ctx, game);

    // Vs bot, the bot's reply is saved with the move, so the message is edited once (ADR 0005).
    const turn = await playTurn(store, ticTacToe, game, seat, { cell: Number(match(ctx, 2)) });
    if (!turn.ok) return toast(ctx, refusalText(turn));
    await answerAfterCommit(ctx);
    await renderGame(ctx.api, db, turn.game, boardView(turn.game));
  });
}
