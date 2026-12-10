import { describe, expect, it } from 'vitest';
import { missingGames } from './checks';
import type { Tournament } from './types';

const now = Date.parse('2027-01-12T12:00:00+01:00');
const PAST = '2027-01-11T20:00:00+01:00';
const FUTURE = '2027-01-14T20:00:00+01:00';

const base = (over: Partial<Pick<Tournament, 'rounds' | 'matches' | 'knockout'>> = {}) => ({
  rounds: [],
  matches: [],
  knockout: { stages: { quarter: {}, semi: {}, final: {} }, ties: {} },
  ...over,
});

describe('missingGames', () => {
  it('accepts rounds without a game that have not started', () => {
    const t = base({
      rounds: [{ number: 1, start: FUTURE }, { number: 2 }],
      matches: [
        { id: 'a', round: 1, home: 'a', away: 'b' },
        { id: 'b', round: 2, home: 'a', away: 'c' },
      ],
    });
    expect(missingGames(t, now)).toEqual([]);
  });

  it('flags a round that has started without a game', () => {
    const t = base({
      rounds: [
        { number: 1, start: PAST },
        { number: 2, start: PAST, game: 'four' },
      ],
      matches: [
        { id: 'a', round: 1, home: 'a', away: 'b' },
        { id: 'b', round: 2, home: 'a', away: 'c' },
      ],
    });
    expect(missingGames(t, now)).toEqual(['round 1']);
  });

  it('flags a round with a match moved into the past, or with a result', () => {
    const moved = base({
      rounds: [{ number: 1, start: FUTURE }],
      matches: [{ id: 'a', round: 1, home: 'a', away: 'b', start: PAST }],
    });
    expect(missingGames(moved, now)).toEqual(['round 1']);
    const played = base({
      rounds: [{ number: 1 }],
      matches: [{ id: 'a', round: 1, home: 'a', away: 'b', result: 'draw' }],
    });
    expect(missingGames(played, now)).toEqual(['round 1']);
  });

  it('flags a knockout stage that has started, or has a played tie, without a game', () => {
    expect(missingGames(base(), now)).toEqual([]);
    const t = base({
      knockout: {
        stages: { quarter: { start: PAST }, semi: { start: FUTURE }, final: {} },
        ties: { sf1: { games: [{ result: 'draw' }] }, final: { start: FUTURE } },
      },
    });
    expect(missingGames(t, now)).toEqual(['quarter stage', 'semi stage']);
    const withGames = base({
      knockout: {
        stages: { quarter: { start: PAST, game: 'four' }, semi: { game: 'walls' }, final: {} },
        ties: { sf1: { noShow: 'home' } },
      },
    });
    expect(missingGames(withGames, now)).toEqual([]);
  });
});
