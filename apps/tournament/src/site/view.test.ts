import { describe, expect, it } from 'vitest';
import { defineTournament } from '../rules/types';
import { buildView } from './view';

const HOUR = 3_600_000;
const t = defineTournament({
  name: 'Test',
  timeZone: 'Europe/Madrid',
  windowHours: 24,
  players: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
    { id: 'd', name: 'D' },
  ],
  rounds: [
    { number: 1, game: 'four', start: '2027-01-11T20:00:00+01:00' },
    { number: 2, game: 'walls', start: '2027-01-12T20:00:00+01:00' },
    { number: 3, game: 'fleet' },
  ],
  matches: [
    { id: 'r1m1', round: 1, home: 'a', away: 'b', result: 'home' },
    {
      id: 'r1m2',
      round: 1,
      home: 'c',
      away: 'd',
      start: '2027-01-13T10:00:00+01:00',
      result: 'draw',
    },
    { id: 'r2m1', round: 2, home: 'a', away: 'c' },
    { id: 'r2m2', round: 2, home: 'b', away: 'd', result: 'away' },
    { id: 'r3m1', round: 3, home: 'a', away: 'd' },
    { id: 'r3m2', round: 3, home: 'b', away: 'c' },
  ],
  playoff: { ties: {} },
  knockout: {
    stages: { quarter: { game: 'four' }, semi: { game: 'four' }, final: { game: 'four' } },
    ties: {},
  },
  tiebreaks: [],
});

describe('buildView', () => {
  it('has rounds but no matches before the draw', () => {
    const view = buildView({ ...t, matches: [] }, Date.parse('2027-01-01T12:00:00+01:00'));
    expect(view.drawn).toBe(false);
    expect(view.rounds.map((r) => r.matches)).toEqual([[], [], []]);
    expect(view.currentRound).toBe(1);
    expect(buildView(t, Date.parse('2027-01-01T12:00:00+01:00')).drawn).toBe(true);
  });

  it('opens the last round started', () => {
    const now = Date.parse('2027-01-12T21:00:00+01:00');
    const view = buildView(t, now);
    expect(view.currentRound).toBe(2);
    expect(view.rounds[0]!.played).toBe(2);
    expect(view.rounds[0]!.matches.map((m) => m.moved)).toEqual([false, true]);
    expect(view.rounds[2]!.matches[0]!.status.kind).toBe('unscheduled');
  });

  it('stays on it past the 24 hours, and lists its late matches', () => {
    const view = buildView(t, Date.parse('2027-01-14T21:00:00+01:00'));
    expect(view.currentRound).toBe(2);
    expect(view.pending.map((m) => [m.match.id, m.status.kind])).toEqual([['r2m1', 'late']]);
  });

  it('is not held back by a match left behind in an earlier round', () => {
    const behind = {
      ...t,
      matches: t.matches.map((m) =>
        m.id === 'r1m1' ? { id: m.id, round: m.round, home: m.home, away: m.away } : m,
      ),
    };
    const view = buildView(behind, Date.parse('2027-01-12T21:00:00+01:00'));
    expect(view.currentRound).toBe(2);
    expect(view.pending.map((m) => m.match.id)).toEqual(['r1m1']);
  });

  it('opens the first round before the start, and the next once one is finished', () => {
    expect(buildView(t, Date.parse('2027-01-10T12:00:00+01:00')).currentRound).toBe(1);
    const done = {
      ...t,
      matches: t.matches.map((m) => (m.id === 'r2m1' ? { ...m, result: 'home' as const } : m)),
    };
    expect(buildView(done, Date.parse('2027-01-14T21:00:00+01:00')).currentRound).toBe(3);
  });

  it('marks unplayed matches overdue once the league closes', () => {
    const closed = { ...t, leagueDeadline: '2027-01-14T20:00:00+01:00' };
    const view = buildView(closed, Date.parse('2027-01-14T21:00:00+01:00'));
    expect(view.pending.map((m) => m.status.kind)).toEqual(['overdue']);
  });

  it('lists a late match by when it was played', () => {
    const late = {
      ...t,
      matches: t.matches.map((m) =>
        m.id === 'r1m1' ? { ...m, playedAt: '2027-01-14T18:00:00+01:00' } : m,
      ),
    };
    const view = buildView(late, Date.parse('2027-01-14T21:00:00+01:00'));
    expect(view.latest.map((m) => m.match.id)).toEqual(['r1m1', 'r1m2', 'r2m2']);
  });

  it('lists the latest results first, a moved match by its own start', () => {
    const view = buildView(t, Date.parse('2027-01-13T12:00:00+01:00') + HOUR);
    expect(view.latest.map((m) => m.match.id)).toEqual(['r1m2', 'r2m2', 'r1m1']);
  });
});
