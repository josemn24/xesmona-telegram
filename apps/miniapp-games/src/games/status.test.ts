// Built on tic-tac-toe's state: the helpers only read `turn`, so any engine's state will do.
import type { GameSnapshot } from '@xesmona/games/api';
import { ticTacToe, type State } from '@xesmona/games/tic-tac-toe';
import { describe, expect, it } from 'vitest';
import { applyBroadcast, isHidden, isMyTurn, playerName, savedOutcome, statusText } from './status';

const ADA = { seat: 0, kind: 'human', displayName: 'Ada' } as const;
const BOB = { seat: 1, kind: 'human', displayName: 'Bob' } as const;
const BOT = { seat: 1, kind: 'bot', displayName: 'Bot' } as const;

function snapshotOf(fields: Partial<GameSnapshot<State>> = {}): GameSnapshot<State> {
  return {
    id: '3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d',
    gameType: ticTacToe.type,
    status: 'playing',
    mode: 'pvp',
    botLevel: null,
    version: 3,
    round: 0,
    state: ticTacToe.initialState(0),
    result: null,
    winnerSeat: null,
    players: [ADA, BOB],
    you: 0,
    clock: null,
    ...fields,
  };
}

const vsBot = (fields: Partial<GameSnapshot<State>> = {}) =>
  snapshotOf({ mode: 'vs_bot', botLevel: 'hard', players: [ADA, BOT], ...fields });

describe('playerName', () => {
  it('marks the viewer and names the bot by its level', () => {
    expect(playerName(snapshotOf(), 0)).toBe('Ada (you)');
    expect(playerName(snapshotOf(), 1)).toBe('Bob');
    expect(playerName(snapshotOf({ you: null }), 0)).toBe('Ada');
    expect(playerName(vsBot(), 1)).toBe('Bot (Hard)');
    expect(playerName(vsBot({ botLevel: null }), 1)).toBe('Bot');
  });

  it('shows an empty seat as …', () => {
    expect(playerName(snapshotOf({ status: 'waiting', players: [ADA] }), 1)).toBe('…');
  });
});

describe('isMyTurn', () => {
  it("is true only on the viewer's turn while playing, before an outcome", () => {
    expect(isMyTurn(snapshotOf(), null)).toBe(true);
    expect(isMyTurn(snapshotOf(), { winner: 1 })).toBe(false);
    expect(isMyTurn(snapshotOf({ state: ticTacToe.initialState(1) }), null)).toBe(false);
    expect(isMyTurn(snapshotOf({ you: null }), null)).toBe(false);
    expect(isMyTurn(snapshotOf({ status: 'waiting' }), null)).toBe(false);
  });
});

describe('statusText', () => {
  it('waits for players, and says when the game expired', () => {
    expect(statusText(snapshotOf({ status: 'waiting' }), null, false)).toBe('Waiting for players…');
    expect(statusText(snapshotOf({ status: 'expired' }), null, false)).toBe('This game expired.');
  });

  it('shows whose turn it is', () => {
    expect(statusText(snapshotOf(), null, false)).toBe('Your turn');
    expect(statusText(snapshotOf(), null, true)).toBe('Sending…');
    expect(statusText(snapshotOf({ state: ticTacToe.initialState(1) }), null, false)).toBe(
      'Waiting for Bob…',
    );
    expect(statusText(vsBot({ state: ticTacToe.initialState(1) }), null, false)).toBe(
      'Waiting for Bot (Hard)…',
    );
    expect(statusText(snapshotOf({ you: null }), null, false)).toBe('Ada to move · watching');
  });

  it('shows a draw from the server or from the engine', () => {
    const finished = snapshotOf({ status: 'finished', result: 'draw' });
    expect(statusText(finished, null, false)).toBe('Draw! 🤝');
    expect(statusText(snapshotOf(), 'draw', true)).toBe('Draw! 🤝');
  });

  it('names the winner from the server or from the engine', () => {
    const won = { status: 'finished', result: 'win' } as const;
    expect(statusText(snapshotOf({ ...won, winnerSeat: 0 }), null, false)).toBe('You win! 🎉');
    expect(statusText(snapshotOf({ ...won, winnerSeat: 1 }), null, false)).toBe('Bob wins!');
    expect(statusText(vsBot({ ...won, winnerSeat: 1 }), null, false)).toBe('The bot wins! 🤖');
    expect(statusText(snapshotOf({ you: null, ...won, winnerSeat: 0 }), null, false)).toBe(
      'Ada wins!',
    );
    // The optimistic outcome shows before the server's answer.
    expect(statusText(snapshotOf(), { winner: 0 }, true)).toBe('You win! 🎉');
    expect(statusText(snapshotOf({ ...won }), null, false)).toBe('Game over');
  });
});

describe('applyBroadcast', () => {
  it('takes the game fields from the broadcast and keeps the players and the viewer', () => {
    const before = vsBot();
    const state = ticTacToe.initialState(1);
    const after = applyBroadcast(before, {
      version: 4,
      state,
      status: 'finished',
      result: 'win',
      winner_seat: 1,
      round: 2,
      mode: 'vs_bot',
      clock: null,
    });
    expect(after).toEqual({
      ...before,
      version: 4,
      state,
      status: 'finished',
      result: 'win',
      winnerSeat: 1,
      round: 2,
    });
  });
});

describe('applyBroadcast without state', () => {
  it('keeps the current state for a game with hidden information', () => {
    const before = snapshotOf();
    const after = applyBroadcast(before, {
      version: 4,
      state: null,
      status: 'playing',
      result: null,
      winner_seat: null,
      round: 0,
      mode: 'pvp',
      clock: null,
    });
    expect(after).toEqual({ ...before, version: 4 });
  });
});

describe('savedOutcome', () => {
  it('is null while the game is on', () => {
    expect(savedOutcome(snapshotOf())).toBeNull();
  });

  it('is the saved winner or draw once the game is over', () => {
    expect(savedOutcome(snapshotOf({ status: 'finished', result: 'win', winnerSeat: 1 }))).toEqual({
      winner: 1,
    });
    expect(savedOutcome(snapshotOf({ status: 'finished', result: 'draw' }))).toBe('draw');
  });
});

describe('competitive games (ADR 0019)', () => {
  const clock = (fields: Partial<NonNullable<GameSnapshot<State>['clock']>> = {}) => ({
    timeControl: { baseMs: 120_000, incrementMs: 2_000 },
    ms: [120_000, 120_000] as [number, number],
    runningSeat: null,
    since: null,
    pause: null,
    lobby: null,
    endReason: null,
    ...fields,
  });

  it('say the lobby, a cancelled lobby and a win on time', () => {
    const lobby = snapshotOf({
      status: 'lobby',
      clock: clock({ lobby: { ready: [], deadline: 0 } }),
    });
    expect(statusText(lobby, null, false)).toBe('Waiting for both players to be ready…');
    const cancelled = snapshotOf({ status: 'expired', clock: clock({ endReason: 'cancelled' }) });
    expect(statusText(cancelled, null, false)).toBe("Not started: a player wasn't ready.");
    const flagged = (winnerSeat: 0 | 1) =>
      snapshotOf({
        status: 'finished',
        result: 'win',
        winnerSeat,
        clock: clock({ endReason: 'flag' }),
      });
    expect(statusText(flagged(0), null, false)).toBe('You win on time! 🎉');
    expect(statusText(flagged(1), null, false)).toBe('Bob won on time');
    // Cap Football (ADR 0024): running out of time gave the deciding goal, not the match.
    const decided = (winnerSeat: 0 | 1, timeoutBonusMs = 30_000) => {
      const game = flagged(winnerSeat);
      const timed = game.clock && {
        ...game.clock,
        timeControl: { ...game.clock.timeControl, timeoutBonusMs },
      };
      return { ...game, clock: timed ?? null };
    };
    expect(statusText(decided(0), null, false)).toBe('You win! 🎉');
    expect(statusText(decided(1), null, false)).toBe('Bob wins!');
    // Chess adds no time, and says why it ended on its own line (ADR 0026).
    expect(statusText(decided(1, 0), null, false)).toBe('Bob wins!');
    // The state has no outcome: the saved result does.
    expect(savedOutcome(flagged(1))).toEqual({ winner: 1 });
  });

  it('take the clock from a broadcast', () => {
    const running = clock({ runningSeat: 1, since: 5 });
    const next = applyBroadcast(snapshotOf({ clock: clock() }), {
      version: 4,
      state: null,
      status: 'playing',
      result: null,
      winner_seat: null,
      round: 0,
      mode: 'pvp',
      clock: running,
    });
    expect(next.clock).toEqual(running);
  });
});

describe('isHidden', () => {
  const view = ticTacToe.initialState(0);

  it('is false for an engine without viewFor', () => {
    expect(isHidden(ticTacToe, view)).toBe(false);
  });

  it('is true throughout for an engine with viewFor and no isPublic (Sink the Fleet)', () => {
    expect(isHidden({ type: 'fleet', viewFor: () => view }, view)).toBe(true);
  });

  it("follows the engine's isPublic on the view otherwise (ADR 0023)", () => {
    const engine = { type: 'caps', viewFor: () => view, isPublic: (s: State) => s.turn === 0 };
    expect(isHidden(engine, view)).toBe(false);
    expect(isHidden(engine, { ...view, turn: 1 })).toBe(true);
  });
});
