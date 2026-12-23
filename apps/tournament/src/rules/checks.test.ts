import { describe, expect, it } from 'vitest';
import { dateProblems, GAME_LINK, missingGames } from './checks';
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

describe('GAME_LINK', () => {
  it('takes message links, with or without a topic', () => {
    expect('https://t.me/c/123/567').toMatch(GAME_LINK);
    expect('https://t.me/c/123/4/567').toMatch(GAME_LINK);
    expect('https://t.me/somegroup/567').toMatch(GAME_LINK);
    expect('https://t.me/somegroup/4/567').toMatch(GAME_LINK);
  });

  it('rejects anything else', () => {
    expect('https://t.me/c/123').not.toMatch(GAME_LINK);
    expect('https://t.me/c/123/4/5/6').not.toMatch(GAME_LINK);
    expect('https://example.com/c/123/567').not.toMatch(GAME_LINK);
  });
});

describe('dateProblems', () => {
  const match = { id: 'a', round: 1, home: 'a', away: 'b' };
  const dated = (over: Partial<Tournament> = {}) => ({
    ...base({ rounds: [{ number: 1, start: PAST }], matches: [match] }),
    windowHours: 24,
    leagueDeadline: FUTURE,
    ...over,
  });

  it('accepts a late match played before the league closes', () => {
    const matches = [{ ...match, result: 'home' as const, playedAt: '2027-01-12T11:00:00+01:00' }];
    expect(dateProblems(dated({ matches }), now)).toEqual([]);
  });

  it('flags rounds, matches and ties on the wrong side of the closing date', () => {
    const t = dated({
      leagueDeadline: PAST,
      matches: [{ ...match, start: FUTURE }],
      knockout: {
        stages: { quarter: { start: '2027-01-10T20:00:00+01:00' }, semi: {}, final: {} },
        ties: {},
      },
    });
    expect(dateProblems(t, now)).toEqual([
      'round 1 starts after the league closes',
      'a starts after the league closes',
      ...['qf1', 'qf2', 'qf3', 'qf4'].map((id) => `${id} starts before the league closes`),
    ]);
  });

  it('flags a match played before its start, in the future, late or without a result', () => {
    const played = (playedAt: string, over = {}) =>
      dateProblems(dated({ matches: [{ ...match, result: 'home', playedAt, ...over }] }), now);
    expect(played('2027-01-11T19:00:00+01:00')).toEqual(['a was played before its start']);
    expect(played('2027-01-13T19:00:00+01:00')).toEqual(['a was played in the future']);
    expect(played('2027-01-15T19:00:00+01:00')).toContain('a was played after the league closed');
    expect(played('2027-01-12T11:00:00+01:00', { result: undefined })).toEqual([
      'a was played but has no result',
    ]);
  });

  it('flags a tie closed before its deadline', () => {
    const closed = (start: string) =>
      dateProblems(
        dated({
          leagueDeadline: '2027-01-10T20:00:00+01:00',
          rounds: [],
          matches: [],
          knockout: {
            stages: { quarter: {}, semi: { start }, final: {} },
            ties: { sf1: { deadlinePassed: true } },
          },
        }),
        now,
      );
    expect(closed(PAST)).toEqual(['sf1 is closed before its deadline']);
    expect(closed('2027-01-10T20:00:00+01:00')).toEqual([]);
  });
});
