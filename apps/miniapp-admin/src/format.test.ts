import type { AdminMetrics } from '@xesmona/games/api';
import { describe, expect, it } from 'vitest';
import {
  change,
  formatCount,
  gameName,
  isEmptyPeriod,
  languageName,
  share,
  weekLabel,
} from './format';
import { SAMPLE_METRICS } from './sample';

describe('change', () => {
  it('goes up, down or stays flat, in whole percent', () => {
    expect(change(15, 10)).toEqual({ text: '+50%', trend: 'up' });
    expect(change(5, 10)).toEqual({ text: '-50%', trend: 'down' });
    expect(change(10, 10)).toEqual({ text: '0%', trend: 'flat' });
    expect(change(1001, 1000)).toEqual({ text: '0%', trend: 'flat' });
    expect(change(2, 3)).toEqual({ text: '-33%', trend: 'down' });
  });

  it('says new from nothing, and nothing from nothing', () => {
    expect(change(4, 0)).toEqual({ text: 'new', trend: 'up' });
    expect(change(0, 0)).toEqual({ text: '—', trend: 'flat' });
    expect(change(0, 8)).toEqual({ text: '-100%', trend: 'down' });
  });
});

describe('share', () => {
  it('rounds to whole percent', () => {
    expect(share(1, 3)).toBe('33%');
    expect(share(2, 3)).toBe('67%');
    expect(share(5, 5)).toBe('100%');
  });

  it('has no share of an empty total', () => {
    expect(share(0, 0)).toBe('—');
  });
});

describe('isEmptyPeriod', () => {
  const totals = SAMPLE_METRICS.totals;
  const zero = { current: 0, previous: 3 };

  it('is true only with no games and no players', () => {
    expect(isEmptyPeriod(SAMPLE_METRICS)).toBe(false);
    const empty: AdminMetrics = {
      ...SAMPLE_METRICS,
      totals: { ...totals, gamesStarted: zero, activePlayers: zero },
    };
    expect(isEmptyPeriod(empty)).toBe(true);
    expect(
      isEmptyPeriod({ ...empty, totals: { ...empty.totals, activePlayers: totals.activePlayers } }),
    ).toBe(false);
  });
});

describe('labels', () => {
  it('names weeks by their UTC Monday', () => {
    expect(weekLabel('2026-12-07')).toBe('7 Dec');
    expect(weekLabel('2027-01-04')).toBe('4 Jan');
  });

  it('names games and languages, falling back to the code', () => {
    expect(gameName('fleet')).toBe('Sink the Fleet');
    expect(gameName('petanque')).toBe('petanque');
    expect(languageName('es')).toBe('Spanish (es)');
    expect(languageName('unknown')).toBe('Unknown');
    expect(languageName('not a code!')).toBe('not a code!');
  });

  it('groups thousands', () => {
    expect(formatCount(12345)).toBe('12,345');
  });
});

describe('sample metrics', () => {
  it('cover 12 weeks', () => {
    expect(SAMPLE_METRICS.weeklyPlayers).toHaveLength(12);
  });
});
