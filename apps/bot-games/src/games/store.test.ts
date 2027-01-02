// How `turnStore` turns the database's answers to a save into values, without a database: a fake
// `rpc`. The SQL that gives those answers is covered by clock.db.test.ts.
import type { Db } from '@xesmona/contracts';
import { ticTacToe } from '@xesmona/games/tic-tac-toe';
import { describe, expect, it } from 'vitest';
import { gameOf } from './fixtures';
import { RefusedError, turnStore } from './store';

const game = gameOf(ticTacToe.initialState(0));
const save = (answer: { data: unknown; error: unknown }) =>
  turnStore({ rpc: () => Promise.resolve(answer) } as unknown as Db).save(game, {
    state: game.state,
    statePublic: false,
    status: 'playing',
    round: game.round,
    moves: [{ seat: 0, move: { cell: 4 } }],
  });
const refused = (code?: string) => save({ data: null, error: { message: 'refused', code } });

describe('turnStore.save', () => {
  it.each([
    ['XC001', 'not_started'],
    ['XC002', 'not_in_lobby'],
    ['XC005', 'time_up'],
  ])('answers %s as %s', async (code, reason) => {
    expect(await refused(code)).toEqual({ ok: false, reason });
  });

  it('answers stale when no row was saved', async () => {
    expect(await save({ data: null, error: null })).toEqual({ ok: false, reason: 'stale' });
  });

  it('throws a refused rematch: a move is never one', async () => {
    await expect(refused('XC003')).rejects.toBeInstanceOf(RefusedError);
  });

  it.each(['XC004', undefined])('throws any other error (%s)', async (code) => {
    const error = await refused(code).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(RefusedError);
  });
});
