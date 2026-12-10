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
  knockout: {
    stages: { quarter: { game: 'four' }, semi: { game: 'four' }, final: { game: 'four' } },
    ties: {},
  },
  tiebreaks: [],
});

describe('buildView', () => {
  it('opens the round with an open match', () => {
    const now = Date.parse('2027-01-12T21:00:00+01:00');
    const view = buildView(t, now);
    expect(view.currentRound).toBe(2);
    expect(view.rounds[0]!.played).toBe(2);
    expect(view.rounds[0]!.matches.map((m) => m.moved)).toEqual([false, true]);
    expect(view.rounds[2]!.matches[0]!.status.kind).toBe('unscheduled');
  });

  it('falls back to the first unfinished round', () => {
    const now = Date.parse('2027-01-14T21:00:00+01:00'); // round 2's window is over
    expect(buildView(t, now).currentRound).toBe(2);
  });

  it('lists the latest results first, a moved match by its own start', () => {
    const view = buildView(t, Date.parse('2027-01-13T12:00:00+01:00') + HOUR);
    expect(view.latest.map((m) => m.match.id)).toEqual(['r1m2', 'r2m2', 'r1m1']);
  });
});
