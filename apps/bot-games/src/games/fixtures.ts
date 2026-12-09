// Test fixtures shared by the tests that need no database. Not used by the bot itself.
import type { GameEngine } from '@xesmona/games';
import { ticTacToe, type MoveError, type State } from '@xesmona/games/tic-tac-toe';
import type { Game } from './model';

/** A game as the store would load it, with `fields` overriding the defaults. */
export function gameOf<S>(state: S, fields: Partial<Game<S>> = {}): Game<S> {
  return {
    id: '3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d',
    gameType: 'test',
    mode: 'pvp',
    botLevel: null,
    status: 'playing',
    state,
    version: 4,
    renderedVersion: 4,
    round: 2,
    result: null,
    winnerSeat: null,
    createdBy: 1,
    players: [],
    message: null,
    clock: null,
    ...fields,
  };
}

/** Tic-tac-toe without a bot: what any game without `chooseMove` looks like to the bot. */
export const ticTacToeWithoutBot: GameEngine<State, number, MoveError> = {
  type: ticTacToe.type,
  initialState: ticTacToe.initialState,
  parseMove: ticTacToe.parseMove,
  encodeMove: ticTacToe.encodeMove,
  applyMove: ticTacToe.applyMove,
  outcome: ticTacToe.outcome,
  legalMoves: ticTacToe.legalMoves,
};
