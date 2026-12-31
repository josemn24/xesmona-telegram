// The knockouts (ADR 0021): the top 8 of the league, 1v8, 4v5, 2v7 and 3v6, then the winners of
// 1v8 and 4v5 meet, and so do those of 2v7 and 3v6. The better-placed player is home. When 8th
// and 9th are level on points, a play-off decides the last places first.
import { levelGroups, playoff, type Playoff } from './playoff';
import { leagueComplete, type StandingsRow } from './standings';
import { decideTie, nextFirst, type TieState } from './tie';
import type { MatchStatus } from './time';
import type { Stage, TieId, Tournament } from './types';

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

/** What the bracket waits for before its players are settled, in this order. */
export type Pending = 'league' | 'dice' | 'playoff';

/** `waiting`: for the players to be settled (the bracket is provisional), or for earlier ties. */
export type TieStatus = MatchStatus | { kind: 'waiting'; for: Pending | 'ties' };

export interface Tie<P extends string = string> extends TieState<P> {
  id: TieId;
  stage: Stage;
  homeFrom: Source;
  awayFrom: Source;
  status: TieStatus;
}

export interface Bracket<P extends string = string> {
  /** The seeds may still change, or some are missing. */
  provisional: boolean;
  /** Why it is provisional. */
  pending?: Pending;
  /** The league is over and only the dice can order these players, in each group. */
  dice: P[][];
  playoff: Playoff<P>;
  /** Best first; without the places a play-off has yet to decide. */
  seeds: readonly P[];
  ties: Tie<P>[];
}

export function bracket<P extends string>(
  tournament: Pick<Tournament<P>, 'matches' | 'playoff' | 'knockout' | 'windowHours'>,
  table: readonly StandingsRow<P>[],
  now: number,
): Bracket<P> {
  const cut = playoff(tournament, table, now);
  const seeds = [...cut.direct, ...cut.through];
  // Whoever is or may be in the top 8 needs an order; the rest of the table doesn't.
  const inPlay = new Set([...cut.direct, ...cut.group]);
  const leagueOver = leagueComplete(tournament.matches);
  const dice = leagueOver ? levelGroups(table.filter((row) => inPlay.has(row.player))) : [];
  const pending: Pending | undefined = !leagueOver
    ? 'league'
    : dice.length > 0
      ? 'dice'
      : cut.state === 'playing'
        ? 'playoff'
        : undefined;

  const ties: Tie<P>[] = [];
  const winnerOf = (id: TieId) => ties.find((tie) => tie.id === id)?.winner;
  const resolve = (source: Source): P | undefined =>
    'seed' in source ? seeds[source.seed - 1] : pending ? undefined : winnerOf(source.winnerOf);

  for (const { id, stage, ...sources } of LAYOUT) {
    let { home: homeFrom, away: awayFrom } = sources;
    const settings = tournament.knockout.stages[stage];
    const record = tournament.knockout.ties[id] ?? {};
    const games = record.games ?? [];
    const start = record.start ?? settings.start;
    let home = resolve(homeFrom);
    let away = resolve(awayFrom);
    // In later rounds the better-placed of the two is home, whichever side they came from.
    if (home && away && seeds.indexOf(away) < seeds.indexOf(home)) {
      [home, away] = [away, home];
      [homeFrom, awayFrom] = [awayFrom, homeFrom];
    }
    ties.push({
      id,
      stage,
      homeFrom,
      awayFrom,
      games,
      nextFirst: nextFirst(games),
      ...(home && { home }),
      ...(away && { away }),
      ...(start && { start }),
      ...(settings.game && { game: settings.game }),
      ...(home && away && !pending
        ? decideTie(home, away, record, start, now, tournament.windowHours)
        : { status: { kind: 'waiting', for: pending ?? 'ties' } }),
    });
  }
  return {
    provisional: pending !== undefined,
    ...(pending && { pending }),
    dice,
    playoff: cut,
    seeds,
    ties,
  };
}
