import type { Seat } from '@xesmona/games';
import { describe, expect, it } from 'vitest';
import type { Player } from '../games/model';
import { NOTICE_COOLDOWN_S, NOTICE_DELAY_S, PRESENCE_FRESH_S } from './config';
import { decide, type DecideInput } from './decide';
import type { NoticeState } from './store';

const NOW = new Date('2026-12-07T12:00:00Z');
const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);

const PLAYERS: Player[] = [
  { seat: 0, kind: 'human', telegramUserId: 10, displayName: 'Ana' },
  { seat: 1, kind: 'human', telegramUserId: 11, displayName: 'Bruno' },
];

function input(overrides: {
  notice?: Partial<NoticeState>;
  game?: Partial<DecideInput['game']>;
  awaiting?: Seat[];
  seenAt?: [number, Date][];
}): DecideInput {
  return {
    notice: {
      gameId: 'g',
      version: 4,
      changedAt: ago(NOTICE_DELAY_S),
      isStart: false,
      attempts: 0,
      live: null,
      notifiedAt: [null, null],
      ...overrides.notice,
    },
    game: { version: 4, status: 'playing', mode: 'pvp', players: PLAYERS, ...overrides.game },
    awaiting: overrides.awaiting ?? [1],
    seenAt: new Map(overrides.seenAt ?? []),
    now: NOW,
  };
}

describe('decide', () => {
  it('notifies the awaited player once the delay is over', () => {
    expect(decide(input({}))).toEqual({ deleteLive: false, next: { kind: 'send', seats: [1] } });
  });

  it('waits for the rest of the delay', () => {
    const decision = decide(input({ notice: { changedAt: ago(15) } }));
    expect(decision.next).toEqual({ kind: 'wait', seconds: NOTICE_DELAY_S - 15 });
  });

  it('skips a change that is no longer the latest', () => {
    expect(decide(input({ game: { version: 5 } })).next).toEqual({ kind: 'skip' });
  });

  it('drops games that are over or not between two players', () => {
    expect(decide(input({ game: { status: 'finished' } })).next).toEqual({ kind: 'drop' });
    expect(decide(input({ game: { status: 'expired' } })).next).toEqual({ kind: 'drop' });
    expect(decide(input({ game: { mode: 'vs_bot' } })).next).toEqual({ kind: 'drop' });
  });

  it('leaves alone a player who is watching', () => {
    const decision = decide(input({ seenAt: [[11, ago(PRESENCE_FRESH_S - 5)]] }));
    expect(decision.next).toEqual({ kind: 'idle' });
  });

  it('notifies a player whose last heartbeat is too old', () => {
    const decision = decide(input({ seenAt: [[11, ago(PRESENCE_FRESH_S)]] }));
    expect(decision.next).toEqual({ kind: 'send', seats: [1] });
  });

  it('notifies nobody when the game waits on nobody, or on a bot', () => {
    expect(decide(input({ awaiting: [] })).next).toEqual({ kind: 'idle' });
    const bot: Player = { seat: 1, kind: 'bot', telegramUserId: null, displayName: 'Bot' };
    const players = [PLAYERS[0] as Player, bot];
    expect(decide(input({ game: { players } })).next).toEqual({ kind: 'idle' });
  });

  it('delays, not drops, a notice to a player in their cooldown', () => {
    const decision = decide(input({ notice: { notifiedAt: [null, ago(60)] } }));
    expect(decision.next).toEqual({ kind: 'wait', seconds: NOTICE_COOLDOWN_S - 60 });
    const later = decide(input({ notice: { notifiedAt: [null, ago(NOTICE_COOLDOWN_S)] } }));
    expect(later.next).toEqual({ kind: 'send', seats: [1] });
  });

  it('notifies both seats at once when both are awaited (fleet setup)', () => {
    expect(decide(input({ awaiting: [0, 1] })).next).toEqual({ kind: 'send', seats: [0, 1] });
    const oneWatching = decide(input({ awaiting: [0, 1], seenAt: [[10, ago(1)]] }));
    expect(oneWatching.next).toEqual({ kind: 'send', seats: [1] });
  });

  it('deletes a live notice once the player it mentions has moved, or the game is over', () => {
    const live = { messageId: 9, seats: [0] as Seat[] };
    expect(decide(input({ notice: { live } })).deleteLive).toBe(true);
    expect(decide(input({ notice: { live }, awaiting: [0] })).deleteLive).toBe(false);
    const over = decide(input({ notice: { live }, awaiting: [0], game: { status: 'finished' } }));
    expect(over).toEqual({ deleteLive: true, next: { kind: 'drop' } });
    // Right after the change, before the delay: deleted now, the next notice waits.
    const early = decide(input({ notice: { live, changedAt: ago(1) } }));
    expect(early).toEqual({
      deleteLive: true,
      next: { kind: 'wait', seconds: NOTICE_DELAY_S - 1 },
    });
  });
});
