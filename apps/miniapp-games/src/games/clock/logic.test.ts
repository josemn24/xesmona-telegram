import type { ClockSnapshot } from '@xesmona/games/clock';
import { describe, expect, it } from 'vitest';
import {
  clockEndsInMs,
  clockStartsInMs,
  clockTone,
  formatClock,
  formatCountdown,
  isRunning,
  secondTicked,
  shouldFlag,
  startCountdown,
} from './logic';

const NOW = 1_800_000_000_000;

const clock = (fields: Partial<ClockSnapshot> = {}): ClockSnapshot => ({
  timeControl: { baseMs: 300_000, incrementMs: 3_000 },
  ms: [300_000, 300_000],
  runningSeat: 0,
  since: NOW,
  pause: null,
  lobby: null,
  endReason: null,
  ...fields,
});

describe('formatClock', () => {
  it('shows minutes and seconds, rounding up, and tenths under 10 s', () => {
    expect(formatClock(300_000)).toBe('5:00');
    expect(formatClock(299_001)).toBe('5:00');
    expect(formatClock(299_000)).toBe('4:59');
    expect(formatClock(61_000)).toBe('1:01');
    expect(formatClock(10_000)).toBe('0:10');
    expect(formatClock(9_999)).toBe('0:09.9');
    expect(formatClock(9_450)).toBe('0:09.4');
    expect(formatClock(99)).toBe('0:00.0');
    expect(formatClock(-5)).toBe('0:00.0');
  });

  it('counts a lobby down in whole seconds', () => {
    expect(formatCountdown(120_000)).toBe('2:00');
    expect(formatCountdown(1)).toBe('0:01');
    expect(formatCountdown(-1)).toBe('0:00');
  });
});

describe('clockTone', () => {
  it('turns low under 20 s and critical under 10 s', () => {
    expect(clockTone(20_000)).toBe('normal');
    expect(clockTone(19_999)).toBe('low');
    expect(clockTone(9_999)).toBe('critical');
  });
});

describe('the start countdown', () => {
  it('counts the 3 s before the first clock, with the skew', () => {
    const starting = clock({ since: NOW + 3_000 });
    expect(startCountdown(starting, NOW, 0)).toBe(3);
    expect(startCountdown(starting, NOW + 2_100, 0)).toBe(1);
    expect(startCountdown(starting, NOW + 3_000, 0)).toBe(0);
    // This phone is 2 s behind the server: the countdown is 2 s shorter on its clock.
    expect(startCountdown(starting, NOW, 2_000)).toBe(1);
    expect(isRunning(starting, 0, NOW, 0)).toBe(false);
    expect(isRunning(starting, 0, NOW + 3_000, 0)).toBe(true);
  });

  it('is not shown in a lobby', () => {
    expect(
      startCountdown(clock({ since: null, lobby: { ready: [], deadline: NOW } }), NOW, 0),
    ).toBe(0);
  });

  it('is not shown while the clock waits for a replay (ADR 0024)', () => {
    const replay = clock({ since: NOW + 2_500, pause: 'replay' });
    expect(startCountdown(replay, NOW, 0)).toBe(0);
    expect(startCountdown({ ...replay, pause: 'start' }, NOW, 0)).toBe(3);
  });
});

describe('clockEndsInMs', () => {
  it('counts to zero on the running seat, the wait before it starts included', () => {
    const replay = clock({ since: NOW + 2_500, pause: 'replay', ms: [10_000, 300_000] });
    expect(clockEndsInMs(replay, 0, NOW, 0)).toBe(12_500);
    expect(clockEndsInMs(replay, 0, NOW + 2_500 + 4_000, 0)).toBe(6_000);
    expect(clockEndsInMs(replay, 0, NOW, 500)).toBe(12_000);
    // At zero, until the server answers.
    expect(clockEndsInMs(replay, 0, NOW + 20_000, 0)).toBe(0);
  });

  it('is null for the other seat, a spectator, a stopped clock or a casual game', () => {
    expect(clockEndsInMs(clock(), 1, NOW, 0)).toBeNull();
    expect(clockEndsInMs(clock(), null, NOW, 0)).toBeNull();
    expect(clockEndsInMs(clock({ since: null, runningSeat: null }), 0, NOW, 0)).toBeNull();
    expect(clockEndsInMs(null, 0, NOW, 0)).toBeNull();
  });
});

describe('clockStartsInMs', () => {
  it("is the wait for the mover's own clock, with the skew", () => {
    const replay = clock({ since: NOW + 2_500, pause: 'replay' });
    expect(clockStartsInMs(replay, 0, NOW, 0)).toBe(2_500);
    expect(clockStartsInMs(replay, 0, NOW, 1_000)).toBe(1_500);
    expect(clockStartsInMs(replay, 0, NOW + 3_000, 0)).toBe(0);
  });

  it('is 0 for the other seat, a spectator, a stopped clock or a casual game', () => {
    const replay = clock({ since: NOW + 2_500, pause: 'replay' });
    expect(clockStartsInMs(replay, 1, NOW, 0)).toBe(0);
    expect(clockStartsInMs(replay, null, NOW, 0)).toBe(0);
    expect(clockStartsInMs(clock({ since: null, runningSeat: null }), 0, NOW, 0)).toBe(0);
    expect(clockStartsInMs(null, 0, NOW, 0)).toBe(0);
  });
});

describe('shouldFlag', () => {
  it('asks only once the running clock is at zero', () => {
    expect(shouldFlag(clock(), NOW + 299_999, 0)).toBe(false);
    expect(shouldFlag(clock(), NOW + 300_000, 0)).toBe(true);
    // The server's clock is ahead of this phone's: its zero comes earlier here.
    expect(shouldFlag(clock(), NOW + 299_000, 1_000)).toBe(true);
  });

  it('never asks with no clock running or before the start', () => {
    expect(shouldFlag(clock({ runningSeat: null }), NOW + 400_000, 0)).toBe(false);
    expect(shouldFlag(clock({ ms: [0, 300_000], since: NOW + 3_000 }), NOW, 0)).toBe(false);
  });
});

describe('secondTicked', () => {
  it('ticks when a whole second passes under 10 s', () => {
    expect(secondTicked(9_050, 8_950)).toBe(true);
    expect(secondTicked(9_950, 9_050)).toBe(false);
    expect(secondTicked(10_050, 9_950)).toBe(true);
    expect(secondTicked(11_050, 10_950)).toBe(false);
    expect(secondTicked(50, 0)).toBe(false);
  });
});
