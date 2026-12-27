// The knockouts (ADR 0021): the top 8 of the league, 1v8, 4v5, 2v7 and 3v6, then the winners of
// 1v8 and 4v5 meet, and so do those of 2v7 and 3v6. One game per tie; the better-placed player
// is home and moves first, a draw is replayed with the other player moving first, and if the
// deadline passes without a winner the better-placed player goes through, once the organiser
// confirms it: the result may only be waiting to be written down.
import { leagueComplete, type StandingsRow } from './standings';
import { matchStatus, type MatchStatus } from './time';
import type { CompetitiveGame, Side, Stage, StartTime, TieGame, TieId, Tournament } from './types';

/** Where a side of a tie comes from: a place in the league or the winner of an earlier tie. */
export type Source = { seed: number } | { winnerOf: TieId };

const LAYOUT: { id: TieId; stage: Stage; home: Source; away: Source }[] = [
  { id: 'qf1', stage: 'quarter', home: { seed: 1 }, away: { seed: 8 } },
  { id: 'qf2', stage: 'quarter', home: { seed: 4 }, away: { seed: 5 } },
  { id: 'qf3', stage: 'quarter', home: { seed: 2 }, away: { seed: 7 } },
  { id: 'qf4', stage: 'quarter', home: { seed: 3 }, away: { seed: 6 } },
  { id: 'sf1', stage: 'semi', home: { winnerOf: 'qf1' }, away: { winnerOf: 'qf2' } },
  { id: 'sf2', stage: 'semi', home: { winnerOf: 'qf3' }, away: { winnerOf: 'qf4' } },
  { id: 'final', stage: 'final', home: { winnerOf: 'sf1' }, away: { winnerOf: 'sf2' } },
];

export const QUALIFIERS = 8;

/**
 * `waiting`: for the league to end, for a tiebreak to settle the top 8 (both leave the bracket
 * provisional), or for the earlier ties.
 */
export type TieStatus = MatchStatus | { kind: 'waiting'; for: 'league' | 'tiebreak' | 'ties' };

export interface Tie<P extends string = string> {
  id: TieId;
  stage: Stage;
  game?: CompetitiveGame;
  /** The better-placed player, home in every game's first; known once both sides are. */
  home?: P;
  away?: P;
  homeFrom: Source;
  awayFrom: Source;
  start?: StartTime;
  games: readonly TieGame[];
  winner?: P;
  decidedBy?: 'game' | 'noShow' | 'deadline';
  /** Who moves first in the next game: draws are replayed with the other player first. */
  nextFirst: Side;
  status: TieStatus;
}

export interface Bracket<P extends string = string> {
  /** The league isn't over, or the top 8's order isn't settled: the seeds may still change. */
  provisional: boolean;
  /** Every league match has a result; if still provisional, a tiebreak is missing. */
  leagueOver: boolean;
  seeds: readonly P[];
  ties: Tie<P>[];
}

export function bracket<P extends string>(
  tournament: Pick<Tournament<P>, 'matches' | 'knockout' | 'windowHours'>,
  table: readonly StandingsRow<P>[],
  now: number,
): Bracket<P> {
  // Before the first result the table is only the list of players: seeding it would look like a draw.
  const ranked = tournament.matches.some((match) => match.result !== undefined);
  const seeds = ranked ? table.slice(0, QUALIFIERS).map((row) => row.player) : [];
  // A shared place in the top 8 leaves the seeding open, or who qualifies when 8th shares it.
  const settled = !table.slice(0, QUALIFIERS).some((row) => row.shared);
  const leagueOver = leagueComplete(tournament.matches);
  const provisional = !leagueOver || !settled;
  const place = new Map(table.map((row, i) => [row.player, i]));

  const ties: Tie<P>[] = [];
  const winnerOf = (id: TieId) => ties.find((tie) => tie.id === id)?.winner;
  const resolve = (source: Source): P | undefined =>
    'seed' in source ? seeds[source.seed - 1] : provisional ? undefined : winnerOf(source.winnerOf);

  for (const { id, stage, ...sources } of LAYOUT) {
    let { home: homeFrom, away: awayFrom } = sources;
    const settings = tournament.knockout.stages[stage];
    const record = tournament.knockout.ties[id] ?? {};
    const games = record.games ?? [];
    const start = record.start ?? settings.start;
    let home = resolve(homeFrom);
    let away = resolve(awayFrom);
    // In later rounds the better-placed of the two is home, whichever side they came from.
    if (home && away && (place.get(away) ?? 0) < (place.get(home) ?? 0)) {
      [home, away] = [away, home];
      [homeFrom, awayFrom] = [awayFrom, homeFrom];
    }
    const tie: Tie<P> = {
      id,
      stage,
      homeFrom,
      awayFrom,
      games,
      nextFirst: games.length % 2 === 0 ? 'home' : 'away',
      status: { kind: 'waiting', for: !leagueOver ? 'league' : provisional ? 'tiebreak' : 'ties' },
      ...(home && { home }),
      ...(away && { away }),
      ...(start && { start }),
      ...(settings.game && { game: settings.game }),
    };
    if (home && away && !provisional) {
      const decisive = games.find((game) => game.result !== 'draw')?.result as Side | undefined;
      const status = matchStatus(start, false, now, tournament.windowHours);
      if (record.noShow) {
        tie.winner = record.noShow === 'home' ? away : home;
        tie.decidedBy = 'noShow';
      } else if (decisive) {
        tie.winner = decisive === 'home' ? home : away;
        tie.decidedBy = 'game';
      } else if (record.deadlinePassed && status.kind === 'overdue') {
        tie.winner = home;
        tie.decidedBy = 'deadline';
      }
      tie.status = tie.winner ? matchStatus(start, true, now, tournament.windowHours) : status;
    }
    ties.push(tie);
  }
  return { provisional, leagueOver, seeds, ties };
}
