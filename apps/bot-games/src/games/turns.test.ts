// The turn logic without a database: the save it builds, the refusals, and the bot's reply.
// Saving itself is covered by the *.db.test.ts suites.
import type { Seat } from '@xesmona/games';
import {
  LINES_OF_BOX,
  dotsAndBoxes,
  type State as BoxesState,
} from '@xesmona/games/dots-and-boxes';
import { fourInARow, type State as FourState } from '@xesmona/games/four-in-a-row';
import { ticTacToe, type State } from '@xesmona/games/tic-tac-toe';
import { wallRace, walls, type State as WallsState } from '@xesmona/games/walls';
import { describe, expect, it } from 'vitest';
import { gameOf, ticTacToeWithoutBot } from './fixtures';
import { nextTurn } from './turns';

/** A tic-tac-toe board: `x` is seat 0, `o` seat 1, `.` empty. */
const board = (cells: string, turn: Seat): State => ({
  cells: [...cells].map((c) => (c === 'x' ? 0 : c === 'o' ? 1 : null)),
  turn,
});

const vsBot = { mode: 'vs_bot', botLevel: 'easy' } as const;
const first = () => 0;

const noBot = ticTacToeWithoutBot;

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

  it.each([walls, wallRace])('replies with the bot on $type, at every level', (engine) => {
    for (const botLevel of ['easy', 'normal', 'hard'] as const) {
      const game = gameOf<WallsState>(engine.initialState(0), { mode: 'vs_bot', botLevel });
      const pawn = engine.initialState(0).pawns[0] - 9; // One row up.
      const turn = nextTurn(engine, game, 0, { to: pawn }, first);
      expect(turn.ok && turn.save.moves.map((m) => m.seat), botLevel).toEqual([0, 1]);
      expect(turn.ok && turn.save.state.turn).toBe(0);
    }
  });

  describe('extra turns (Dots and boxes)', () => {
    /** A board with `lines` drawn and `turn` to move. */
    const boxes = (lines: number[], turn: Seat): BoxesState => {
      const state = dotsAndBoxes.initialState(turn);
      return { ...state, lines: state.lines.map((_, i) => lines.includes(i)) };
    };
    const [top, bottom, left, right] = LINES_OF_BOX[0] as [number, number, number, number];

    it('does not reply when the player completes a box and keeps the turn', () => {
      const game = gameOf(boxes([top, bottom, left], 0), vsBot);
      const turn = nextTurn(dotsAndBoxes, game, 0, { line: right }, first);
      expect(turn.ok && turn.save.moves).toEqual([{ seat: 0, move: { line: right } }]);
      expect(turn.ok && turn.save.state.turn).toBe(0);
    });

    it('lets the bot play several moves in one save while it keeps completing boxes', () => {
      // Box 0 has three sides; after the human's quiet move the bot takes it and moves again.
      const quiet = LINES_OF_BOX[11]?.[0] ?? 0;
      const game = gameOf(boxes([top, bottom, left], 0), { mode: 'vs_bot', botLevel: 'normal' });
      const turn = nextTurn(dotsAndBoxes, game, 0, { line: quiet }, first);
      if (!turn.ok) throw new Error(turn.error);
      expect(turn.save.moves.map((m) => m.seat)).toEqual([0, 1, 1]);
      expect(turn.save.moves[1]).toEqual({ seat: 1, move: { line: right } });
      expect(turn.save.state.boxes[0]).toBe(1);
      expect(turn.save.state.turn).toBe(0);
    });

    it('plays a whole game vs bot, each save ending on the human or the end', () => {
      let state = dotsAndBoxes.initialState(0);
      while (!dotsAndBoxes.outcome(state)) {
        const line = dotsAndBoxes.legalMoves(state)[0] ?? 0;
        const turn = nextTurn(dotsAndBoxes, gameOf(state, vsBot), 0, { line }, first);
        if (!turn.ok) throw new Error(turn.error);
        state = turn.save.state;
        expect(dotsAndBoxes.outcome(state) !== null || state.turn === 0).toBe(true);
      }
    });
  });
});
