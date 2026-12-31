// Sample: the draw is published and the first round starts on Monday. Rounds 1 to 4 have a
// date, only rounds 1 and 2 a game; no results yet.
import { defineTournament } from '../../rules/types';
import { LEAGUE } from './league';
import type { Sample } from './sample';

const tournament = defineTournament({
  ...LEAGUE,
  rounds: LEAGUE.rounds.map(({ number, game, start }) => ({
    number,
    ...(number <= 2 && { game }),
    ...(number <= 4 && { start }),
  })),
  matches: LEAGUE.matches.map(({ id, round, home, away }) => ({ id, round, home, away })),
  playoff: { ties: {} },
  knockout: { stages: { quarter: {}, semi: {}, final: {} }, ties: {} },
  tiebreaks: [],
});

export const sample: Sample = {
  id: 'before-start',
  title: 'Before the start',
  description: 'Draw published, no results; some rounds without a date or a game',
  now: '2027-01-08T12:00:00+01:00',
  tournament,
};
