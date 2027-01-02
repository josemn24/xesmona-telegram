import { describe, expect, it } from 'vitest';
import { gameOf } from './fixtures';
import { checkCreatorAction, checkJoin, checkRematch } from './invitation-rules';
import type { Game, GameStatus } from './model';

const CREATOR = 1;
const FRIEND = 2;
const STRANGER = 3;
const VERSION = 4;
const OLD = VERSION - 1;

const OK = { ok: true };
const refusal = (reason: string) => ({ ok: false, reason });

const game = (fields: Partial<Game<unknown>>) =>
  gameOf<unknown>({}, { createdBy: CREATOR, version: VERSION, ...fields });
const invitation = game({ status: 'waiting', mode: null });
const STARTED: GameStatus[] = ['lobby', 'playing', 'finished', 'expired'];

describe('checkCreatorAction', () => {
  it('allows the creator while the invitation waits', () => {
    expect(checkCreatorAction(invitation, CREATOR, VERSION)).toEqual(OK);
  });

  it.each(STARTED)('refuses a game that is %s, whoever taps', (status) => {
    expect(checkCreatorAction(game({ status }), CREATOR, VERSION)).toEqual(refusal('started'));
    expect(checkCreatorAction(game({ status }), STRANGER, OLD)).toEqual(refusal('started'));
  });

  it('refuses anyone else, also on an old button', () => {
    expect(checkCreatorAction(invitation, STRANGER, VERSION)).toEqual(refusal('only_creator'));
    expect(checkCreatorAction(invitation, STRANGER, OLD)).toEqual(refusal('only_creator'));
  });

  it('refuses an old button', () => {
    expect(checkCreatorAction(invitation, CREATOR, OLD)).toEqual(refusal('stale'));
  });
});

describe('checkJoin', () => {
  it('allows anyone but the creator', () => {
    expect(checkJoin(invitation, FRIEND, VERSION)).toEqual(OK);
    expect(checkJoin(invitation, CREATOR, VERSION)).toEqual(refusal('own_game'));
    expect(checkJoin(invitation, CREATOR, OLD)).toEqual(refusal('own_game'));
  });

  it.each(STARTED)('refuses a game that is %s, whoever taps', (status) => {
    expect(checkJoin(game({ status }), FRIEND, VERSION)).toEqual(refusal('started'));
    expect(checkJoin(game({ status }), CREATOR, OLD)).toEqual(refusal('started'));
  });

  it('refuses an old button', () => {
    expect(checkJoin(invitation, FRIEND, OLD)).toEqual(refusal('stale'));
  });
});

describe('checkRematch', () => {
  const players: Game<unknown>['players'] = [
    { seat: 0, kind: 'human', telegramUserId: CREATOR, displayName: 'Ada' },
    { seat: 1, kind: 'human', telegramUserId: FRIEND, displayName: 'Ben' },
  ];
  const clock: Game<unknown>['clock'] = {
    timeControl: { baseMs: 180_000, incrementMs: 2_000 },
    ms: [0, 60_000],
    runningSeat: null,
    since: null,
    pause: null,
    lobby: null,
    endReason: 'flag',
  };

  it.each(['finished', 'expired'] as const)('allows both players once %s', (status) => {
    const over = game({ status, players });
    expect(checkRematch(over, CREATOR, VERSION)).toEqual(OK);
    expect(checkRematch(over, FRIEND, VERSION)).toEqual(OK);
  });

  it('refuses anyone else, also on an old button', () => {
    const over = game({ status: 'finished', players });
    expect(checkRematch(over, STRANGER, VERSION)).toEqual(refusal('not_player'));
    expect(checkRematch(over, STRANGER, OLD)).toEqual(refusal('not_player'));
  });

  it('refuses an old button before looking at the status', () => {
    expect(checkRematch(game({ status: 'playing', players }), CREATOR, OLD)).toEqual(
      refusal('stale'),
    );
  });

  it.each(['waiting', 'lobby', 'playing'] as const)('refuses a game that is %s', (status) => {
    expect(checkRematch(game({ status, players, clock }), CREATOR, VERSION)).toEqual(
      refusal('not_over'),
    );
  });

  it('refuses a competitive game', () => {
    expect(checkRematch(game({ status: 'finished', players, clock }), CREATOR, VERSION)).toEqual(
      refusal('no_rematch'),
    );
  });
});
