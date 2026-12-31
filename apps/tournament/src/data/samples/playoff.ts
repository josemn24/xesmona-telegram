// Sample: the league is over (the first six rounds of the shared one, as in the real format) and
// the play-off is being played. Four players are level on 9 points for two places: Kira has beaten
// Leo, and Pablo and Hugo drew, so they replay with Hugo moving first.
import { defineTournament } from '../../rules/types';
import { LEAGUE } from './league';
import type { Sample } from './sample';

const tournament = defineTournament({
  ...LEAGUE,
  rounds: LEAGUE.rounds.filter(({ number }) => number <= 6),
  matches: LEAGUE.matches.filter(({ round }) => round <= 6),
  playoff: {
    game: 'boxes',
    start: '2027-01-24T20:00:00+01:00',
    ties: {
      po1: { games: [{ result: 'home', link: 'https://t.me/c/1234567890/391' }] },
      po2: { games: [{ result: 'draw', link: 'https://t.me/c/1234567890/392' }] },
    },
  },
  knockout: {
    stages: { quarter: { start: '2027-01-25T20:00:00+01:00' }, semi: {}, final: {} },
    ties: {},
  },
  tiebreaks: [],
});

export const sample: Sample = {
  id: 'playoff',
  title: 'Play-off',
  description: 'League over, four players level at the cut for two places; a tie to be replayed',
  now: '2027-01-25T10:00:00+01:00',
  tournament,
};
