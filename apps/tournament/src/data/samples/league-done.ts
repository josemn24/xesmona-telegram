// Sample: the league is over and the quarter-finals are being played. Three players are level
// on 10 points at the cut, for two places: Ada rests and Kira beats Hugo in the play-off. In the
// quarter-finals: a draw to be replayed, a no-show, an upset, and a tie not played yet.
import { defineTournament } from '../../rules/types';
import { LEAGUE } from './league';
import type { Sample } from './sample';

export const PLAYOFF = {
  game: 'boxes',
  start: '2027-01-24T20:00:00+01:00',
  // Kira v Hugo.
  ties: { po1: { games: [{ result: 'home', link: 'https://t.me/c/1234567890/391' }] } },
} as const;

export const QUARTERS = {
  // Fede (1st) v Kira (8th): drawn, the replay is open with Kira moving first.
  qf1: { games: [{ result: 'draw', link: 'https://t.me/c/1234567890/401' }] },
  // Gala (4th) v Javi (5th): Javi didn't show up.
  qf2: { noShow: 'away' },
  // Carla (2nd) v Ada (7th): Ada wins.
  qf3: { games: [{ result: 'away', link: 'https://t.me/c/1234567890/403' }] },
  // Inés (3rd) v Dani (6th): not played yet.
  qf4: {},
} as const;

const tournament = defineTournament({
  ...LEAGUE,
  playoff: PLAYOFF,
  knockout: {
    stages: {
      quarter: { game: 'four', start: '2027-01-25T20:00:00+01:00' },
      semi: { game: 'walls', start: '2027-01-27T20:00:00+01:00' },
      final: {},
    },
    ties: QUARTERS,
  },
  tiebreaks: [],
});

export const sample: Sample = {
  id: 'league-done',
  title: 'Quarter-finals',
  description:
    'League over, a play-off at the cut; quarter-finals with a replay, a no-show and an upset',
  now: '2027-01-26T12:00:00+01:00',
  tournament,
};
