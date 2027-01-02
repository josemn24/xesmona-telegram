// The turn logic without a database: the save it builds, the refusals, and the bot's reply.
// `playTurn`, `submitMove` and `applyTimeout` run on a fake store; saving itself is covered by the *.db.test.ts
// suites.
import type { GameEngine, Seat, TurnState } from '@xesmona/games';
import { capGolf, type State as GolfState } from '@xesmona/games/cap-golf';
import { capSumo } from '@xesmona/games/cap-sumo';
import { chess } from '@xesmona/games/chess';
import { caps, initialState as capsState, type State as CapsState } from '@xesmona/games/caps';
import type { ClockSnapshot } from '@xesmona/games/api';
import {
  LINES_OF_BOX,
  dotsAndBoxes,
  type State as BoxesState,
} from '@xesmona/games/dots-and-boxes';
import {
  fleet,
  shipCells,
  validFleet,
  type Ship,
  type State as FleetState,
} from '@xesmona/games/fleet';
import { fourInARow, type State as FourState } from '@xesmona/games/four-in-a-row';
import { rockPaperScissors } from '@xesmona/games/rock-paper-scissors';
import { ticTacToe, type State } from '@xesmona/games/tic-tac-toe';
import { wallRace, walls, type State as WallsState } from '@xesmona/games/walls';
import { describe, expect, it, vi } from 'vitest';
import { gameOf, ticTacToeWithoutBot } from './fixtures';
import {
  MAX_SAVE_TRIES,
  applyTimeout,
  nextRound,
  nextTurn,
  playTurn,
  submitMove,
  type SaveResult,
  type TurnStore,
} from './turns';

/** A tic-tac-toe board: `x` is seat 0, `o` seat 1, `.` empty. */
const board = (cells: string, turn: Seat): State => ({
  cells: [...cells].map((c) => (c === 'x' ? 0 : c === 'o' ? 1 : null)),
  turn,
});

const vsBot = { mode: 'vs_bot', botLevel: 'easy' } as const;
const first = () => 0;

const noBot = ticTacToeWithoutBot;

/** A finished game vs bot whose rematch the bot starts (`round: 0`) or the person (`round: 1`). */
const over = <S>(state: S, round: number) => gameOf(state, { ...vsBot, status: 'finished', round });

describe('nextRound', () => {
  it('saves a rematch the bot starts with its first move (ADR 0005)', () => {
    expect(nextRound(ticTacToe, over(board('xxxoo....', 1), 0), first)).toEqual({
      state: board('o........', 0),
      statePublic: false,
      round: 1,
      moves: [{ seat: 1, move: { cell: 0 } }],
      status: 'playing',
    });
  });

  it.each([fourInARow, walls, wallRace, dotsAndBoxes, capSumo, capGolf])(
    'takes turns starting in $type',
    (engine: GameEngine<TurnState, unknown, string>) => {
      const opened = nextRound(engine, over(engine.initialState(0), 0), first);
      expect(opened.moves.map((m) => m.seat)).toEqual([1]);
      expect(opened.state.turn).toBe(0);
      const waiting = nextRound(engine, over(engine.initialState(0), 1), first);
      expect(waiting).toMatchObject({ round: 2, moves: [], state: { turn: 0 } });
    },
  );

  it.each([caps, fleet, rockPaperScissors])(
    'waits for the person where both choose first, in $type',
    (engine: GameEngine<TurnState, unknown, string>) => {
      const opened = nextRound(engine, over(engine.initialState(0), 0), first);
      expect(opened).toMatchObject({ round: 1, moves: [], status: 'playing' });
      expect(opened.state).toMatchObject({ starting: 1 });
    },
  );

  it('draws another hole for a rematch of Cap Golf, and saves it', () => {
    const ended = { ...capGolf.initialState(0), hole: 2, shots: 5 };
    const game = gameOf<GolfState>(ended, { status: 'finished', round: 0 });
    const holes = [0, 0.2, 0.4, 0.6, 0.8].map((n) => {
      const saved = nextRound(capGolf, game, () => n);
      expect(saved).toMatchObject({ round: 1, moves: [], status: 'playing' });
      expect(saved.state).toMatchObject({ starting: 1, turn: 1, shots: 0, last: null });
      return saved.state.hole;
    });
    expect(holes).toEqual([0, 1, 3, 4, 5]);
  });

  it('plays the bot’s first shot on the new hole of Cap Golf', () => {
    const ended = { ...capGolf.initialState(0), hole: 0, shots: 5 };
    const opened = nextRound(capGolf, over(ended, 0), first);
    expect(opened.moves.map((m) => m.seat)).toEqual([1]);
    expect(opened.state).toMatchObject({ hole: 1, starting: 1, turn: 0, shots: 1 });
    expect(opened.state.last).toMatchObject({ seat: 1, ...opened.moves[0]!.move });
  });

  it('plays no move between two people', () => {
    const game = gameOf(board('xxxoo....', 1), { status: 'finished', round: 0 });
    expect(nextRound(noBot, game)).toMatchObject({ state: board('.........', 1), moves: [] });
  });
});

describe('a round the bot starts, after both choose', () => {
  const start = <S extends TurnState>(engine: { initialState(starting: Seat): S }) =>
    gameOf(engine.initialState(1), { ...vsBot, round: 1 });

  it('saves the formations and the first shot together (Cap Football)', () => {
    const turn = nextTurn(caps, start(caps), 0, { formation: 'balanced' });
    if (!turn.ok) throw new Error(turn.error);
    expect(turn.save.moves.map((m) => m.seat)).toEqual([0, 1, 1]);
    expect(turn.save).toMatchObject({ statePublic: true, state: { shots: 1, turn: 0 } });
  });

  it('saves the fleets and the first shots together (Sink the Fleet)', () => {
    const ships: Ship[] = [
      { cell: 0, length: 4, vertical: false },
      { cell: 16, length: 3, vertical: false },
      { cell: 32, length: 3, vertical: false },
      { cell: 48, length: 2, vertical: false },
    ];
    const turn = nextTurn(fleet, start(fleet), 0, { fleet: ships });
    if (!turn.ok) throw new Error(turn.error);
    expect(turn.save.state.shots[0]).toEqual([]);
    expect(turn.save.state.shots[1].length).toBeGreaterThan(0);
    expect(turn.save.state.turn).toBe(0);
  });

  it('answers a throw, and chooses again after a tie', () => {
    const win = nextTurn(rockPaperScissors, start(rockPaperScissors), 0, { hand: 1 }, first);
    expect(win.ok && win.save).toMatchObject({ status: 'finished', winnerSeat: 0 });
    const tie = nextTurn(rockPaperScissors, start(rockPaperScissors), 0, { hand: 0 }, first);
    expect(tie.ok && tie.save.state).toMatchObject({ hands: [null, 'rock'], tie: 'rock' });
    if (!tie.ok) throw new Error(tie.error);
    const again = gameOf(tie.save.state, { ...vsBot, round: 1 });
    const last = nextTurn(rockPaperScissors, again, 0, { hand: 1 }, first);
    expect(last.ok && last.save).toMatchObject({ status: 'finished', winnerSeat: 0 });
  });
});

describe('nextTurn', () => {
  it('saves a two-player move in the engine format, keeping the round', () => {
    const turn = nextTurn(ticTacToe, gameOf(board('.........', 0)), 0, { cell: 4 });
    expect(turn).toEqual({
      ok: true,
      save: {
        state: board('....x....', 1),
        statePublic: false,
        round: 2,
        moves: [{ seat: 0, move: { cell: 4 } }],
        status: 'playing',
      },
    });
  });

  // ADR 0023: a state's `isPublic` goes with it, computed after the bot's replies, so the bot's
  // formation that completes Cap Football's setup makes the save public.
  it("saves the engine's isPublic of the state after the bot's replies", () => {
    // Public when the board holds an even number of marks: after the human's move it doesn't,
    // after the bot's reply it does.
    const even = {
      ...ticTacToe,
      isPublic: (s: State) => s.cells.filter((c) => c !== null).length % 2 === 0,
    };
    const vsBotTurn = nextTurn(even, gameOf(board('.........', 0), vsBot), 0, { cell: 4 }, first);
    expect(vsBotTurn).toMatchObject({ ok: true, save: { statePublic: true } });
    const pvpTurn = nextTurn(even, gameOf(board('.........', 0)), 0, { cell: 4 });
    expect(pvpTurn).toMatchObject({ ok: true, save: { statePublic: false } });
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
        statePublic: false,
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

  describe('Sink the Fleet vs bot', () => {
    /** Rows 1, 3, 5 and 7 from column A. */
    const HUMAN: Ship[] = [
      { cell: 0, length: 4, vertical: false },
      { cell: 16, length: 3, vertical: false },
      { cell: 32, length: 3, vertical: false },
      { cell: 48, length: 2, vertical: false },
    ];
    /** Columns H, F, D and B from row 1. */
    const BOT: Ship[] = [
      { cell: 7, length: 4, vertical: true },
      { cell: 5, length: 3, vertical: true },
      { cell: 3, length: 3, vertical: true },
      { cell: 1, length: 2, vertical: true },
    ];
    const cells = (ships: Ship[]) => ships.flatMap(shipCells);
    const water = (ships: Ship[]) =>
      Array.from({ length: 64 }, (_, cell) => cell).filter((cell) => !cells(ships).includes(cell));

    it('places the bot fleet in the same save as the human one, and the human shoots first', () => {
      const game = gameOf(fleet.initialState(0), { mode: 'vs_bot', botLevel: 'hard' });
      const turn = nextTurn(fleet, game, 0, { fleet: HUMAN });
      if (!turn.ok) throw new Error(turn.error);
      expect(turn.save.moves.map((m) => m.seat)).toEqual([0, 1]);
      expect(turn.save.state.fleets[0]).toEqual(HUMAN);
      expect(validFleet(turn.save.state.fleets[1] ?? [])).toBe(true);
      expect(turn.save.state.turn).toBe(0);
    });

    it('lets the bot shoot until it misses, in one save', () => {
      const state: FleetState = { fleets: [HUMAN, BOT], shots: [[], []], starting: 0, turn: 0 };
      const turn = nextTurn(fleet, gameOf(state, vsBot), 0, { shot: 63 });
      if (!turn.ok) throw new Error(turn.error);
      const botShots = turn.save.state.shots[1];
      expect(botShots.length).toBe(turn.save.moves.length - 1);
      // Every bot shot but the last hit; the last missed and handed the turn back.
      const last = botShots.at(-1) ?? -1;
      expect(cells(HUMAN)).not.toContain(last);
      expect(botShots.slice(0, -1).every((cell) => cells(HUMAN).includes(cell))).toBe(true);
      expect(turn.save.state.turn).toBe(0);
    });

    it('allows a run of bot hits longer than the human has cells left', () => {
      // The human has three cells left (one water) and the bot has shot every water cell: after
      // the human's miss the bot hits 12 times in a row and wins.
      const human = water(BOT).slice(0, -1).concat(cells(BOT).slice(0, -2));
      const lastWater = water(BOT).at(-1) ?? 0;
      const state: FleetState = {
        fleets: [HUMAN, BOT],
        shots: [human, water(HUMAN)],
        starting: 0,
        turn: 0,
      };
      expect(fleet.legalMoves(state)).toHaveLength(3);
      const turn = nextTurn(fleet, gameOf(state, vsBot), 0, { shot: lastWater });
      if (!turn.ok) throw new Error(turn.error);
      expect(turn.save.moves).toHaveLength(13);
      expect(turn.save).toMatchObject({ status: 'finished', result: 'win', winnerSeat: 1 });
    });
  });

  describe('competitive games (ADR 0019)', () => {
    const clock: ClockSnapshot = {
      timeControl: { baseMs: 120_000, incrementMs: 2_000 },
      ms: [120_000, 120_000],
      runningSeat: 0,
      since: 1_000,
      pause: null,
      lobby: null,
      endReason: null,
    };
    /** Sink the Fleet's setup, its lobby: no clock runs yet. */
    const setupClock: ClockSnapshot = {
      ...clock,
      runningSeat: null,
      since: null,
      lobby: { ready: [], deadline: 2_000 },
    };
    const SHIPS: Ship[] = [
      { cell: 0, length: 4, vertical: false },
      { cell: 16, length: 3, vertical: false },
      { cell: 32, length: 3, vertical: false },
      { cell: 48, length: 2, vertical: false },
    ];

    it('names the mover and the seat whose clock runs next', () => {
      const game = gameOf<FourState>(fourInARow.initialState(0), { clock });
      const turn = nextTurn(fourInARow, game, 0, { column: 3 });
      expect(turn.ok && turn.save).toMatchObject({ mover: 0, runningSeat: 1 });
    });

    it("keeps the mover's clock running on an extra turn (Dots and boxes)", () => {
      const initial = dotsAndBoxes.initialState(0);
      const [top, bottom, left, right] = LINES_OF_BOX[0] as [number, number, number, number];
      const state = {
        ...initial,
        lines: initial.lines.map((_, i) => [top, bottom, left].includes(i)),
      };
      const turn = nextTurn(dotsAndBoxes, gameOf(state, { clock }), 0, { line: right });
      expect(turn.ok && turn.save).toMatchObject({ mover: 0, runningSeat: 0 });
    });

    it("names the seat still placing its fleet after Sink the Fleet's first fleet", () => {
      const game = gameOf(fleet.initialState(0), { clock: setupClock });
      const turn = nextTurn(fleet, game, 1, { fleet: SHIPS });
      expect(turn.ok && turn.save).toMatchObject({ mover: 1, runningSeat: 0 });
    });

    it('runs no clock after the winning move', () => {
      const turn = nextTurn(ticTacToe, gameOf(board('xx.oo....', 0), { clock }), 0, { cell: 2 });
      expect(turn.ok && turn.save).toMatchObject({
        status: 'finished',
        mover: 0,
        runningSeat: null,
      });
    });

    it('leaves casual saves as they were', () => {
      const turn = nextTurn(fourInARow, gameOf<FourState>(fourInARow.initialState(0)), 0, {
        column: 3,
      });
      expect(turn.ok && Object.keys(turn.save)).not.toContain('mover');
      expect(turn.ok && Object.keys(turn.save)).not.toContain('runningSeat');
    });

    it('refuses moves in a ready lobby', () => {
      const game = gameOf<FourState>(fourInARow.initialState(0), {
        clock: setupClock,
        status: 'lobby',
      });
      expect(nextTurn(fourInARow, game, 0, { column: 3 })).toEqual({
        ok: false,
        error: 'not_playing',
      });
    });
  });
});

/** A store that answers what each test says; without an answer, nothing is found or applied. */
function fakeStore(
  answers: { save?: SaveResult<unknown>; find?: unknown; saveTimeout?: unknown } = {},
) {
  const calls = {
    find: vi.fn(() => Promise.resolve(answers.find)),
    save: vi.fn(() => Promise.resolve(answers.save)),
    saveTimeout: vi.fn(() => Promise.resolve(answers.saveTimeout)),
  };
  return { calls, store: calls as unknown as TurnStore };
}

/** A competitive game's clock, with seat 0's running. */
const running: ClockSnapshot = {
  timeControl: { baseMs: 180_000, incrementMs: 2_000, timeoutBonusMs: 30_000 },
  ms: [180_000, 180_000],
  runningSeat: 0,
  since: 1_000,
  pause: null,
  lobby: null,
  endReason: null,
};

describe('playTurn', () => {
  const game = gameOf(board('.........', 0));
  const play = (store: TurnStore, cell = 4) => playTurn(store, ticTacToe, game, 0, { cell });

  it('saves the turn and answers the saved game', async () => {
    const saved = gameOf(board('....x....', 1), { version: 5 });
    const { calls, store } = fakeStore({ save: { ok: true, game: saved } });
    expect(await play(store)).toEqual({ ok: true, game: saved });
    expect(calls.save).toHaveBeenCalledExactlyOnceWith(
      game,
      expect.objectContaining({ state: board('....x....', 1), status: 'playing' }),
    );
  });

  it('saves nothing for a refused move', async () => {
    const { calls, store } = fakeStore();
    expect(await play(store, 99)).toMatchObject({ ok: false, error: 'invalid_move' });
    expect(calls.save).not.toHaveBeenCalled();
  });

  it.each(['stale', 'not_started', 'not_in_lobby'] as const)(
    'answers %s when the store refuses the save for it',
    async (reason) => {
      const { calls, store } = fakeStore({ save: { ok: false, reason } });
      expect(await play(store)).toEqual({ ok: false, error: reason });
      expect(calls.saveTimeout).not.toHaveBeenCalled();
    },
  );

  it('answers flagged with the game the store ended on time (ADR 0019)', async () => {
    const ended = gameOf(game.state, {
      status: 'finished',
      result: 'win',
      winnerSeat: 1,
      clock: { ...running, runningSeat: null, since: null, endReason: 'flag' },
    });
    const { store } = fakeStore({ save: { ok: true, game: ended } });
    expect(await play(store)).toEqual({ ok: false, error: 'flagged', game: ended });
  });

  it('lets an unexpected error through', async () => {
    const { calls, store } = fakeStore();
    calls.save.mockRejectedValue(new Error('database down'));
    await expect(play(store)).rejects.toThrow('database down');
  });

  describe('a move after the time ran out, where a timeout is a rule (ADR 0024)', () => {
    const late = gameOf<CapsState>(capsState(0, undefined, 777), {
      gameType: 'caps',
      clock: running,
    });
    const shoot = (store: TurnStore) => playTurn(store, caps, late, 0, { cap: 4, dx: 0, dy: -400 });
    const timeUp = { ok: false, reason: 'time_up' } as const;

    it('applies the timeout instead of the move', async () => {
      const after = { ...late, version: 5 };
      const { calls, store } = fakeStore({ save: timeUp, saveTimeout: after });
      expect(await shoot(store)).toEqual({ ok: false, error: 'timed_out', game: after });
      expect(calls.saveTimeout).toHaveBeenCalledExactlyOnceWith(
        late,
        expect.objectContaining({
          seat: 0,
          state: expect.objectContaining({ score: [0, 1], shots: 0 }) as unknown,
        }),
      );
      expect(calls.find).not.toHaveBeenCalled();
    });

    it('answers the fresh game when another call applied it first', async () => {
      const fresh = { ...late, version: 6 };
      const { calls, store } = fakeStore({ save: timeUp, find: fresh });
      expect(await shoot(store)).toEqual({ ok: false, error: 'timed_out', game: fresh });
      expect(calls.find).toHaveBeenCalledExactlyOnceWith('caps', late.id);
    });

    it('answers the game it had when there is none to load', async () => {
      const { store } = fakeStore({ save: timeUp });
      expect(await shoot(store)).toEqual({ ok: false, error: 'timed_out', game: late });
    });
  });
});

describe('submitMove', () => {
  const stale = { ok: false, error: 'stale' };
  const lost = { ok: false, reason: 'stale' } as const;

  describe('a move that depends on the position', () => {
    const game = gameOf(board('.........', 0));
    const submit = (
      store: TurnStore,
      seen: { version: number; round?: number },
      move: unknown = { cell: 4 },
    ) => submitMove(store, ticTacToe, game, { seat: 0, move, ...seen });

    it('is played when chosen on the latest version, with or without a round', async () => {
      const saved = gameOf(board('....x....', 1), { version: 5 });
      const { calls, store } = fakeStore({ save: { ok: true, game: saved } });
      expect(await submit(store, { version: 4, round: 2 })).toEqual({ ok: true, game: saved });
      expect(await submit(store, { version: 4 })).toEqual({ ok: true, game: saved });
      expect(calls.save).toHaveBeenCalledTimes(2);
    });

    it('is stale on an old version or round, and saves nothing', async () => {
      const { calls, store } = fakeStore();
      expect(await submit(store, { version: 3, round: 2 })).toEqual(stale);
      expect(await submit(store, { version: 4, round: 1 })).toEqual(stale);
      expect(calls.save).not.toHaveBeenCalled();
    });

    it('is stale before it is malformed', async () => {
      const { store } = fakeStore();
      expect(await submit(store, { version: 3 }, 'nonsense')).toEqual(stale);
      expect(await submit(store, { version: 4 }, 'nonsense')).toMatchObject({
        error: 'invalid_move',
      });
    });

    it('is not retried when it loses the race', async () => {
      const { calls, store } = fakeStore({ save: lost });
      expect(await submit(store, { version: 4 })).toEqual(stale);
      expect(calls.save).toHaveBeenCalledOnce();
      expect(calls.find).not.toHaveBeenCalled();
    });
  });

  describe('a move either seat may make in any order (ADR 0014)', () => {
    const game = gameOf(chess.initialState(0), { gameType: 'chess' });
    const resign = (store: TurnStore, seen: { version: number; round?: number }) =>
      submitMove(store, chess, game, { seat: 1, move: { action: 'resign' }, ...seen });

    it('is played from an old version of the same round', async () => {
      const saved = { ...game, version: 5 };
      const { store } = fakeStore({ save: { ok: true, game: saved } });
      expect(await resign(store, { version: 1, round: 2 })).toEqual({ ok: true, game: saved });
    });

    it('is tried again on the fresh game when it loses the race', async () => {
      const fresh = { ...game, version: 5 };
      const saved = { ...game, version: 6 };
      const { calls, store } = fakeStore({ save: { ok: true, game: saved }, find: fresh });
      calls.save.mockResolvedValueOnce(lost);
      expect(await resign(store, { version: 4, round: 2 })).toEqual({ ok: true, game: saved });
      expect(calls.find).toHaveBeenCalledExactlyOnceWith('chess', game.id);
      expect(calls.save).toHaveBeenCalledTimes(2);
      expect(calls.save).toHaveBeenLastCalledWith(fresh, expect.anything());
    });

    it('does not land in a rematch that started meanwhile', async () => {
      const rematch = { ...game, version: 6, round: 3 };
      const { calls, store } = fakeStore({ save: lost, find: rematch });
      expect(await resign(store, { version: 4, round: 2 })).toEqual(stale);
      expect(calls.save).toHaveBeenCalledOnce();
    });

    it('gives up after losing every try', async () => {
      const { calls, store } = fakeStore({ save: lost, find: game });
      expect(await resign(store, { version: 4, round: 2 })).toEqual(stale);
      expect(calls.save).toHaveBeenCalledTimes(MAX_SAVE_TRIES);
    });
  });
});

describe('applyTimeout', () => {
  const late = gameOf<CapsState>(capsState(0, undefined, 777), { clock: running });

  it('saves the state after the timeout, with the next clock and its replay', async () => {
    const after = { ...late, version: 5 };
    const { calls, store } = fakeStore({ saveTimeout: after });
    expect(await applyTimeout(store, caps, late)).toBe(after);
    const next = caps.timeout(late.state, 0);
    if (!next.ok) throw new Error(next.reason);
    expect(calls.saveTimeout).toHaveBeenCalledExactlyOnceWith(late, {
      seat: 0,
      state: next.state,
      statePublic: true,
      status: 'playing',
      runningSeat: next.state.turn,
      clockDelayMs: caps.clockDelayMs(next.state),
    });
  });

  it('saves nothing when no clock runs or the game is not in play', async () => {
    const { calls, store } = fakeStore();
    for (const game of [
      { ...late, clock: null },
      { ...late, clock: { ...running, runningSeat: null } },
      { ...late, status: 'finished' as const },
    ]) {
      expect(await applyTimeout(store, caps, game)).toBeUndefined();
    }
    expect(calls.saveTimeout).not.toHaveBeenCalled();
  });

  it('saves nothing for an engine without timeout', async () => {
    const { calls, store } = fakeStore();
    const game = gameOf(board('.........', 0), { clock: running });
    expect(await applyTimeout(store, ticTacToe, game)).toBeUndefined();
    expect(calls.saveTimeout).not.toHaveBeenCalled();
  });

  it('saves nothing when the engine refuses it, and logs it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { calls, store } = fakeStore();
    // The clock names a seat that isn't the one to move.
    const game = { ...late, clock: { ...running, runningSeat: 1 as const } };
    expect(await applyTimeout(store, caps, game)).toBeUndefined();
    expect(calls.saveTimeout).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
