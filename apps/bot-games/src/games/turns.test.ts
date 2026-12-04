// The turn logic without a database: the save it builds, the refusals, and the bot's reply.
// Saving itself is covered by the *.db.test.ts suites.
import type { GameEngine, Seat } from '@xesmona/games';
import { fourInARow, type State as FourState } from '@xesmona/games/four-in-a-row';
import { ticTacToe, type MoveError, type State } from '@xesmona/games/tic-tac-toe';
import { describe, expect, it } from 'vitest';
import type { Game } from './store';
import { nextTurn } from './turns';

function gameOf<S>(state: S, fields: Partial<Game<S>> = {}): Game<S> {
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
    ...fields,
  };
}

/** A tic-tac-toe board: `x` is seat 0, `o` seat 1, `.` empty. */
const board = (cells: string, turn: Seat): State => ({
  cells: [...cells].map((c) => (c === 'x' ? 0 : c === 'o' ? 1 : null)),
  turn,
});

const vsBot = { mode: 'vs_bot', botLevel: 'easy' } as const;
const first = () => 0;

/** Tic-tac-toe without a bot, as Walls ships before Phase 4b. */
const noBot: GameEngine<State, number, MoveError> = {
  type: ticTacToe.type,
  initialState: ticTacToe.initialState,
  parseMove: ticTacToe.parseMove,
  encodeMove: ticTacToe.encodeMove,
  applyMove: ticTacToe.applyMove,
  outcome: ticTacToe.outcome,
  legalMoves: ticTacToe.legalMoves,
};

describe('nextTurn', () => {
  it('saves a two-player move in the engine format, keeping the round', () => {
    const turn = nextTurn(ticTacToe, gameOf(board('.........', 0)), 0, { cell: 4 });
    expect(turn).toEqual({
      ok: true,
      save: {
        state: board('....x....', 1),
        round: 2,
        moves: [{ seat: 0, move: { cell: 4 } }],
        status: 'playing',
      },
    });
  });

  it('refuses moves in a game that is not being played', () => {
    const game = gameOf(board('.........', 0), { status: 'finished' });
    expect(nextTurn(ticTacToe, game, 0, { cell: 4 })).toEqual({ ok: false, error: 'not_playing' });
  });

  it('refuses malformed moves without an engine reason', () => {
    const game = gameOf(board('.........', 0));
    for (const input of [{ cell: 9 }, { cell: -1 }, { column: 3 }, 'x', null]) {
      expect(nextTurn(ticTacToe, game, 0, input)).toEqual({ ok: false, error: 'invalid_move' });
    }
  });

  it('refuses illegal moves with the engine reason', () => {
    expect(nextTurn(ticTacToe, gameOf(board('.........', 0)), 1, { cell: 4 })).toEqual({
      ok: false,
      error: 'not_your_turn',
      reason: 'not_your_turn',
    });
    expect(nextTurn(ticTacToe, gameOf(board('x........', 1)), 1, { cell: 0 })).toEqual({
      ok: false,
      error: 'invalid_move',
      reason: 'occupied',
    });
  });

  it('adds the bot reply for the other seat in the same save, vs bot', () => {
    const game = gameOf(board('.........', 0), vsBot);
    const turn = nextTurn(ticTacToe, game, 0, { cell: 4 }, first);
    expect(turn).toEqual({
      ok: true,
      save: {
        state: board('o...x....', 0),
        round: 2,
        moves: [
          { seat: 0, move: { cell: 4 } },
          { seat: 1, move: { cell: 0 } },
        ],
        status: 'playing',
      },
    });
  });

  it('does not reply to a winning move, and saves the win', () => {
    const game = gameOf(board('xx.oo....', 0), vsBot);
    const turn = nextTurn(ticTacToe, game, 0, { cell: 2 }, first);
    expect(turn.ok && turn.save).toMatchObject({
      moves: [{ seat: 0, move: { cell: 2 } }],
      status: 'finished',
      result: 'win',
      winnerSeat: 0,
    });
  });

  it('saves a draw without a winner', () => {
    const turn = nextTurn(ticTacToe, gameOf(board('xoxxooox.', 0)), 0, { cell: 8 });
    expect(turn.ok && turn.save).toMatchObject({ status: 'finished', result: 'draw' });
    expect(turn.ok && 'winnerSeat' in turn.save).toBe(false);
  });

  it('plays two-player games with an engine that has no bot', () => {
    const turn = nextTurn(noBot, gameOf(board('.........', 0)), 0, { cell: 4 });
    expect(turn.ok && turn.save.moves).toEqual([{ seat: 0, move: { cell: 4 } }]);
  });

  it('fails loudly on a game vs bot whose engine has no bot', () => {
    const game = gameOf(board('.........', 0), vsBot);
    expect(() => nextTurn(noBot, game, 0, { cell: 4 })).toThrow('has no bot');
  });

  it('works the same for Four in a row', () => {
    const game = gameOf<FourState>(fourInARow.initialState(0), vsBot);
    const turn = nextTurn(fourInARow, game, 0, { column: 3 }, first);
    expect(turn.ok && turn.save.moves.map((m) => m.seat)).toEqual([0, 1]);
    expect(turn.ok && turn.save.moves[0]).toEqual({ seat: 0, move: { column: 3 } });
    expect(nextTurn(fourInARow, game, 0, { column: 7 })).toEqual({
      ok: false,
      error: 'invalid_move',
    });
  });
});
