// What the page shows, computed once per render from the data file and the current time.
import { bracket, type Bracket } from '../rules/bracket';
import { standings, type StandingsRow } from '../rules/standings';
import { matchStatus, startOf, toMillis, type MatchStatus } from '../rules/time';
import type { Match, Round, Tournament } from '../rules/types';

export interface MatchView<P extends string = string> {
  match: Match<P>;
  status: MatchStatus;
  /** Moved away from its round's start time. */
  moved: boolean;
}

export interface RoundView<P extends string = string> {
  round: Round;
  matches: MatchView<P>[];
  played: number;
}

export interface View<P extends string = string> {
  table: StandingsRow<P>[];
  rounds: RoundView<P>[];
  /** The round the page opens: the first with an open match, else the first not finished. */
  currentRound: number | undefined;
  latest: MatchView<P>[];
  bracket: Bracket<P>;
}

export function buildView<P extends string>(tournament: Tournament<P>, now: number): View<P> {
  const table = standings(tournament);
  const rounds = tournament.rounds.map((round) => {
    const matches = tournament.matches
      .filter((match) => match.round === round.number)
      .map((match) => ({
        match,
        status: matchStatus(
          startOf(match, tournament.rounds),
          match.result !== undefined,
          now,
          tournament.windowHours,
        ),
        moved: match.start !== undefined && match.start !== round.start,
      }));
    return { round, matches, played: matches.filter((m) => m.match.result !== undefined).length };
  });

  const withOpen = rounds.find((r) => r.matches.some((m) => m.status.kind === 'open'));
  const unfinished = rounds.find((r) => r.played < r.matches.length);
  const currentRound = (withOpen ?? unfinished ?? rounds.at(-1))?.round.number;

  return {
    table,
    rounds,
    currentRound,
    latest: latestResults(rounds, tournament.rounds),
    bracket: bracket(tournament, table, now),
  };
}

/** The most recent results first, by start time (a moved match by its own). */
export function latestResults<P extends string>(
  rounds: readonly RoundView<P>[],
  allRounds: readonly Round[],
  count = 6,
): MatchView<P>[] {
  const startMs = (view: MatchView<P>) => {
    const start = startOf(view.match, allRounds);
    return start === undefined ? 0 : toMillis(start);
  };
  return rounds
    .flatMap((round) => round.matches)
    .filter((view) => view.match.result !== undefined)
    .sort((a, b) => startMs(b) - startMs(a) || b.match.id.localeCompare(a.match.id))
    .slice(0, count);
}
