// The tournament's data (ADR 0021), edited by hand: see README.md for each kind of change.
// Only facts and the organiser's decisions go here; the table and the bracket are computed.
// This is the only data the production build shows; the scenarios in samples/ are for
// development.
import { defineTournament } from '../rules/types';

export const tournament = defineTournament({
  name: 'Xes Games',
  timeZone: 'Europe/Madrid',
  windowHours: 24,
  // The draw depends on this order as well as on the seed: don't reorder it.
  players: [
    { id: 'carlos', name: 'Carlos' },
    { id: 'dark', name: 'Dark' },
    { id: 'diego', name: 'Diego' },
    { id: 'gomez', name: 'Gómez' },
    { id: 'jackobo', name: 'Jackobo' },
    { id: 'javi', name: 'Javi' },
    { id: 'lambda', name: 'Lambda' },
    { id: 'manuel', name: 'Manuel' },
    { id: 'neak', name: 'Neak' },
    { id: 'palmera', name: 'Palmera' },
    { id: 'sergio', name: 'Sergio' },
    { id: 'vedas', name: 'Vedas' },
  ],
  // The seed is six dice rolled in the group on 2026-12-27: 6, 3, 2, 5, 2, 1. The pairings and
  // home players are final; dates and games may change.
  // Draw: pnpm --filter @xesmona/tournament schedule --seed 632521 --rounds 6 --from 2026-12-27 --time 21:00 --days sun,mon,tue,wed,fri,sat
  rounds: [
    { number: 1, game: 'four', start: '2026-12-27T21:00:00+01:00' },
    { number: 2, start: '2026-12-28T21:00:00+01:00' },
    { number: 3, start: '2026-12-29T21:00:00+01:00' },
    { number: 4, start: '2026-12-30T21:00:00+01:00' },
    { number: 5, start: '2027-01-01T21:00:00+01:00' },
    { number: 6, start: '2027-01-02T21:00:00+01:00' },
  ],
  matches: [
    {
      id: 'r1m1',
      round: 1,
      home: 'lambda',
      away: 'neak',
      result: 'away',
      link: 'https://t.me/c/5724403287/3154',
    },
    { id: 'r1m2', round: 1, home: 'manuel', away: 'diego' },
    { id: 'r1m3', round: 1, home: 'jackobo', away: 'gomez' },
    { id: 'r1m4', round: 1, home: 'vedas', away: 'dark' },
    { id: 'r1m5', round: 1, home: 'palmera', away: 'carlos' },
    {
      id: 'r1m6',
      round: 1,
      home: 'javi',
      away: 'sergio',
      result: 'away',
      link: 'https://t.me/c/5724403287/3158',
    },
    { id: 'r2m1', round: 2, home: 'diego', away: 'lambda' },
    { id: 'r2m2', round: 2, home: 'neak', away: 'jackobo' },
    { id: 'r2m3', round: 2, home: 'dark', away: 'manuel' },
    { id: 'r2m4', round: 2, home: 'gomez', away: 'palmera' },
    { id: 'r2m5', round: 2, home: 'sergio', away: 'vedas' },
    { id: 'r2m6', round: 2, home: 'carlos', away: 'javi' },
    { id: 'r3m1', round: 3, home: 'lambda', away: 'jackobo' },
    { id: 'r3m2', round: 3, home: 'diego', away: 'dark' },
    { id: 'r3m3', round: 3, home: 'palmera', away: 'neak' },
    { id: 'r3m4', round: 3, home: 'manuel', away: 'sergio' },
    { id: 'r3m5', round: 3, home: 'javi', away: 'gomez' },
    { id: 'r3m6', round: 3, home: 'vedas', away: 'carlos' },
    { id: 'r4m1', round: 4, home: 'dark', away: 'lambda' },
    { id: 'r4m2', round: 4, home: 'jackobo', away: 'palmera' },
    { id: 'r4m3', round: 4, home: 'sergio', away: 'diego' },
    { id: 'r4m4', round: 4, home: 'neak', away: 'javi' },
    { id: 'r4m5', round: 4, home: 'carlos', away: 'manuel' },
    { id: 'r4m6', round: 4, home: 'gomez', away: 'vedas' },
    { id: 'r5m1', round: 5, home: 'lambda', away: 'palmera' },
    { id: 'r5m2', round: 5, home: 'dark', away: 'sergio' },
    { id: 'r5m3', round: 5, home: 'javi', away: 'jackobo' },
    { id: 'r5m4', round: 5, home: 'diego', away: 'carlos' },
    { id: 'r5m5', round: 5, home: 'vedas', away: 'neak' },
    { id: 'r5m6', round: 5, home: 'manuel', away: 'gomez' },
    { id: 'r6m1', round: 6, home: 'sergio', away: 'lambda' },
    { id: 'r6m2', round: 6, home: 'palmera', away: 'javi' },
    { id: 'r6m3', round: 6, home: 'carlos', away: 'dark' },
    { id: 'r6m4', round: 6, home: 'jackobo', away: 'vedas' },
    { id: 'r6m5', round: 6, home: 'gomez', away: 'diego' },
    { id: 'r6m6', round: 6, home: 'neak', away: 'manuel' },
  ],
  knockout: {
    stages: { quarter: { start: '2027-01-04T21:00:00+01:00' }, semi: {}, final: {} },
    ties: {},
  },
  tiebreaks: [],
});
