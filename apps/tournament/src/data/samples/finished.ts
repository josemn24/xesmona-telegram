// Sample: everything played. Kira (8th) wins a replayed quarter-final, Ada (7th) beats Carla and,
// after a replay, Inés, and wins the final against Gala.
import { defineTournament } from '../../rules/types';
import { LEAGUE } from './league';
import { PLAYOFF, QUARTERS } from './league-done';
import type { Sample } from './sample';

const tournament = defineTournament({
  ...LEAGUE,
  playoff: PLAYOFF,
  knockout: {
    stages: {
      quarter: { game: 'four', start: '2027-01-25T20:00:00+01:00' },
      semi: { game: 'walls', start: '2027-01-27T20:00:00+01:00' },
      final: { game: 'fleet', start: '2027-01-29T20:00:00+01:00' },
    },
    ties: {
      ...QUARTERS,
      qf1: {
        games: [...QUARTERS.qf1.games, { result: 'away', link: 'https://t.me/c/1234567890/402' }],
      },
      qf4: { games: [{ result: 'home', link: 'https://t.me/c/1234567890/404' }] },
      // Gala (4th) v Kira (8th).
      sf1: { games: [{ result: 'home', link: 'https://t.me/c/1234567890/411' }] },
      // Inés (3rd) v Ada (7th): drawn, then Ada wins the replay.
      sf2: {
        games: [
          { result: 'draw', link: 'https://t.me/c/1234567890/412' },
          { result: 'away', link: 'https://t.me/c/1234567890/413' },
        ],
      },
      // Gala (4th) v Ada (7th).
      final: { games: [{ result: 'away', link: 'https://t.me/c/1234567890/421' }] },
    },
  },
  tiebreaks: [],
});

export const sample: Sample = {
  id: 'finished',
  title: 'Finished',
  description: 'Every league match and knockout tie played: a champion',
  now: '2027-01-31T12:00:00+01:00',
  tournament,
};
