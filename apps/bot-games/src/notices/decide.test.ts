import type { Seat } from '@xesmona/games';
import type { ClockSnapshot } from '@xesmona/games/clock';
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
      isLobby: false,
      attempts: 0,
      live: null,
      notifiedAt: [null, null],
      ...overrides.notice,
    },
    game: {
      version: 4,
      status: 'playing',
      mode: 'pvp',
      players: PLAYERS,
      clock: null,
      ...overrides.game,
    },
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

const TIME_CONTROL = { baseMs: 300_000, incrementMs: 3_000 };

/** A competitive game's clock (ADR 0019): in its lobby with `ready`, or in play. */
const clock = (ready: Seat[] | null): ClockSnapshot => ({
  timeControl: TIME_CONTROL,
  ms: [300_000, 300_000],
  runningSeat: ready ? null : 0,
  since: ready ? null : NOW.getTime(),
  pause: null,
  lobby: ready ? { ready, deadline: NOW.getTime() + 120_000 } : null,
  endReason: null,
});

const LIVE = { messageId: 99, seats: [0 as Seat] };

describe('decide in a competitive game', () => {
  const lobby = (ready: Seat[], status: 'lobby' | 'playing' = 'lobby') => ({
    status,
    clock: clock(ready),
  });

  it('mentions the creator at once in a ready lobby, with no delay or presence check', () => {
    const decision = decide(
      input({
        notice: { changedAt: NOW, isLobby: true, isStart: true },
        game: lobby([]),
        awaiting: [0, 1],
        seenAt: [[10, NOW]],
      }),
    );
    expect(decision).toEqual({ deleteLive: false, next: { kind: 'send', seats: [0] } });
  });

  it('ignores the cooldown: a lobby has at most one notice anyway', () => {
    const decision = decide(
      input({ notice: { isLobby: true, notifiedAt: [ago(10), null] }, game: lobby([]) }),
    );
    expect(decision.next).toEqual({ kind: 'send', seats: [0] });
  });

  it('sends nothing more while the notice is live', () => {
    const decision = decide(input({ notice: { isLobby: true, live: LIVE }, game: lobby([]) }));
    expect(decision).toEqual({ deleteLive: false, next: { kind: 'idle' } });
  });

  it('deletes the notice once the creator is ready', () => {
    const decision = decide(input({ notice: { isLobby: true, live: LIVE }, game: lobby([0]) }));
    expect(decision).toEqual({ deleteLive: true, next: { kind: 'idle' } });
  });

  it("keeps the notice when only the joiner is ready (the joiner's fleet placed first)", () => {
    const decision = decide(
      input({ notice: { isLobby: true, live: LIVE }, game: lobby([1], 'playing') }),
    );
    expect(decision).toEqual({ deleteLive: false, next: { kind: 'idle' } });
  });

  it("mentions a setup lobby's creator who hasn't placed their fleet", () => {
    const decision = decide(input({ notice: { isLobby: true }, game: lobby([], 'playing') }));
    expect(decision.next).toEqual({ kind: 'send', seats: [0] });
  });

  it('deletes the notice and drops the row once the clock runs: no turn notices', () => {
    const decision = decide(input({ notice: { live: LIVE }, game: { clock: clock(null) } }));
    expect(decision).toEqual({ deleteLive: true, next: { kind: 'drop' } });
  });

  it('deletes the notice of a cancelled lobby', () => {
    const cancelled = { ...clock(null), runningSeat: null, endReason: 'cancelled' as const };
    const decision = decide(
      input({ notice: { live: LIVE }, game: { status: 'expired', clock: cancelled } }),
    );
    expect(decision).toEqual({ deleteLive: true, next: { kind: 'drop' } });
  });

  it('skips a change that is no longer the latest', () => {
    const decision = decide(input({ notice: { version: 3, isLobby: true }, game: lobby([]) }));
    expect(decision.next).toEqual({ kind: 'skip' });
  });
});
