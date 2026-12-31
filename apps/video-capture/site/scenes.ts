// The made-up tournament the site clips show, moment by moment: the site's own sample players and
// league (cut to the six rounds of the real format), with the table and the bracket computed by
// the site's own rules. No games or knockout dates: they aren't decided yet.
import { LEAGUE } from '../../tournament/src/data/samples/league';
import { toMillis } from '../../tournament/src/rules/time';
import type { Result, TieId, TieRecord, Tournament } from '../../tournament/src/rules/types';

export const ROUNDS = 6;

/** The knockout's results, in the order they are shown. The names are who the league leaves in. */
const TIES: readonly [TieId, TieRecord][] = [
  ['qf1', { games: [{ result: 'home' }] }], // Fede (1st) beats Leo (8th)
  ['qf2', { games: [{ result: 'away' }] }], // Javi (5th) beats Inés (4th)
  ['qf3', { games: [{ result: 'away' }] }], // Kira (7th) beats Carla (2nd)
  ['qf4', { games: [{ result: 'home' }] }], // Gala (3rd) beats Dani (6th)
  ['sf1', { games: [{ result: 'home' }] }], // Fede beats Javi
  ['sf2', { games: [{ result: 'away' }] }], // Kira beats Gala
  ['final', { games: [{ result: 'away' }] }], // Kira beats Fede
];
export const TIE_COUNT = TIES.length;

/** Results changed from the sample's so that 8th and 9th aren't level: the clips show no play-off. */
const CHANGED: Record<string, Result> = { r1m2: 'draw', r3m1: 'draw' };

/** What the page shows: the league after some rounds, or the bracket after some ties. */
export type Scene =
  { show: 'table'; roundsPlayed: number } | { show: 'bracket'; tiesPlayed: number };

export function sceneData(scene: Scene): { tournament: Tournament; now: number } {
  const roundsPlayed = scene.show === 'table' ? scene.roundsPlayed : ROUNDS;
  const tiesPlayed = scene.show === 'table' ? 0 : scene.tiesPlayed;
  const tournament: Tournament = {
    ...LEAGUE,
    rounds: LEAGUE.rounds
      .filter(({ number }) => number <= ROUNDS)
      .map(({ number }) => ({ number })),
    matches: LEAGUE.matches
      .filter(({ round }) => round <= ROUNDS)
      .map(({ id, round, home, away, result }) =>
        round <= roundsPlayed
          ? { id, round, home, away, result: CHANGED[id] ?? result }
          : { id, round, home, away },
      ),
    playoff: { ties: {} },
    knockout: {
      stages: { quarter: {}, semi: {}, final: {} },
      ties: Object.fromEntries(TIES.slice(0, tiesPlayed)),
    },
    tiebreaks: [],
  };
  return { tournament, now: toMillis(LEAGUE.leagueDeadline) + 1 };
}
