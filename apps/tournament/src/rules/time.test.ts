import { describe, expect, it } from 'vitest';
import {
  leagueDeadlineOf,
  leagueStatus,
  matchStatus,
  offsetMinutes,
  proposeStarts,
  startOf,
  zonedStart,
} from './time';
import type { Round } from './types';

const HOUR = 3_600_000;
const rounds: Round[] = [
  { number: 1, game: 'four', start: '2027-01-11T20:00:00+01:00' },
  { number: 2, game: 'walls' },
];
const at = (iso: string) => Date.parse(iso);

describe('startOf', () => {
  it("takes the round's start time", () => {
    expect(startOf({ round: 1 }, rounds)).toBe('2027-01-11T20:00:00+01:00');
  });

  it("prefers the match's own start time (a moved match)", () => {
    expect(startOf({ round: 1, start: '2027-01-12T18:00:00+01:00' }, rounds)).toBe(
      '2027-01-12T18:00:00+01:00',
    );
  });

  it('is undefined when neither has one yet', () => {
    expect(startOf({ round: 2 }, rounds)).toBeUndefined();
    expect(startOf({ round: 9 }, rounds)).toBeUndefined();
  });
});

describe('matchStatus', () => {
  const start = '2027-01-11T20:00:00+01:00';

  it('is unscheduled without a start time', () => {
    expect(matchStatus(undefined, false, 0, 24)).toEqual({ kind: 'unscheduled' });
    expect(matchStatus(undefined, true, 0, 24)).toEqual({ kind: 'played' });
  });

  it('is upcoming before the start', () => {
    expect(matchStatus(start, false, at(start) - 1, 24).kind).toBe('upcoming');
  });

  it('is open for 24 hours, with the time left', () => {
    const status = matchStatus(start, false, at(start) + 20 * HOUR, 24);
    expect(status).toMatchObject({ kind: 'open', msLeft: 4 * HOUR });
    expect(matchStatus(start, false, at(start), 24).kind).toBe('open');
  });

  it('is overdue from the deadline on, without a result', () => {
    expect(matchStatus(start, false, at(start) + 24 * HOUR, 24).kind).toBe('overdue');
  });

  it('is played with a result, whatever the time', () => {
    expect(matchStatus(start, true, at(start) - HOUR, 24)).toMatchObject({
      kind: 'played',
      deadline: at(start) + 24 * HOUR,
    });
  });

  it('counts the deadline from a moved start time', () => {
    // Past the first deadline; moved to the next day, it is open again.
    const now = at(start) + 30 * HOUR;
    expect(matchStatus(start, false, now, 24).kind).toBe('overdue');
    const moved = '2027-01-12T20:00:00+01:00';
    expect(matchStatus(moved, false, now, 24)).toMatchObject({
      kind: 'open',
      deadline: at(moved) + 24 * HOUR,
    });
  });
});

describe('leagueStatus', () => {
  const start = '2027-01-11T20:00:00+01:00';
  const from = at(start);
  const closes = from + 10 * 24 * HOUR;
  const status = (now: number, deadline: number | undefined = closes, played = false) =>
    leagueStatus(start, played, now, 24, deadline);

  it('recommends 24 hours, then stays playable until the league closes', () => {
    expect(status(from - 1)).toEqual({
      kind: 'upcoming',
      start: from,
      recommended: from + 24 * HOUR,
    });
    expect(status(from + 20 * HOUR)).toMatchObject({ kind: 'open', msLeft: 4 * HOUR });
    expect(status(from + 24 * HOUR)).toEqual({ kind: 'late', start: from, leagueDeadline: closes });
    expect(status(closes - 1).kind).toBe('late');
    expect(status(closes)).toEqual({ kind: 'overdue', start: from, deadline: closes });
  });

  it('is never overdue while the league has no closing date', () => {
    expect(leagueStatus(start, false, from + 1000 * HOUR, 24, undefined)).toEqual({
      kind: 'late',
      start: from,
    });
  });

  it('never recommends a time after the league closes', () => {
    expect(status(from, from + 5 * HOUR)).toMatchObject({ recommended: from + 5 * HOUR });
  });

  it('is played with a result, and unscheduled without a date', () => {
    expect(status(closes + HOUR, closes, true)).toEqual({ kind: 'played', start: from });
    expect(leagueStatus(undefined, false, 0, 24, closes)).toEqual({ kind: 'unscheduled' });
    expect(leagueStatus(undefined, true, 0, 24, closes)).toEqual({ kind: 'played' });
  });

  it('closes at its own deadline, else when the quarter-finals start', () => {
    const knockout = { stages: { quarter: { start }, semi: {}, final: {} }, ties: {} };
    const leagueDeadline = '2027-01-10T20:00:00+01:00';
    expect(leagueDeadlineOf({ knockout, leagueDeadline })).toBe(at(leagueDeadline));
    expect(leagueDeadlineOf({ knockout })).toBe(from);
    const undated = { stages: { quarter: {}, semi: {}, final: {} }, ties: {} };
    expect(leagueDeadlineOf({ knockout: undated })).toBeUndefined();
  });
});

describe('time zones', () => {
  it("knows Madrid's offset in winter and summer", () => {
    expect(offsetMinutes(at('2027-01-11T12:00:00Z'), 'Europe/Madrid')).toBe(60);
    expect(offsetMinutes(at('2027-07-11T12:00:00Z'), 'Europe/Madrid')).toBe(120);
    expect(offsetMinutes(at('2027-07-11T12:00:00Z'), 'UTC')).toBe(0);
  });

  it('writes a local time with its offset, across a DST change', () => {
    expect(zonedStart('2027-01-11', '20:00', 'Europe/Madrid')).toBe('2027-01-11T20:00:00+01:00');
    // Clocks go forward on 28 March 2027.
    expect(zonedStart('2027-03-27', '20:00', 'Europe/Madrid')).toBe('2027-03-27T20:00:00+01:00');
    expect(zonedStart('2027-03-28', '20:00', 'Europe/Madrid')).toBe('2027-03-28T20:00:00+02:00');
  });

  it('rejects malformed dates', () => {
    expect(() => zonedStart('11/01/2027', '20:00', 'Europe/Madrid')).toThrow();
  });
});

describe('proposeStarts', () => {
  it('takes the listed weekdays from the first date on', () => {
    expect(
      proposeStarts({
        from: '2027-01-11', // a Monday
        time: '20:00',
        weekdays: ['mon', 'tue', 'thu', 'fri'],
        count: 6,
        timeZone: 'Europe/Madrid',
      }),
    ).toEqual([
      '2027-01-11T20:00:00+01:00',
      '2027-01-12T20:00:00+01:00',
      '2027-01-14T20:00:00+01:00',
      '2027-01-15T20:00:00+01:00',
      '2027-01-18T20:00:00+01:00',
      '2027-01-19T20:00:00+01:00',
    ]);
  });
});
