// What the page shows, computed once per render from the data file and the current time.
import { bracket, type Bracket } from '../rules/bracket';
import type { Playoff } from '../rules/playoff';
import { standings, type StandingsRow } from '../rules/standings';
import {
  leagueDeadlineOf,
  leagueStatus,
  startOf,
  toMillis,
  type LeagueStatus,
} from '../rules/time';
import type { Match, Round, Tournament } from '../rules/types';

export interface MatchView<P extends string = string> {
  match: Match<P>;
  status: LeagueStatus;
  /** Moved away from its round's start time. */
  moved: boolean;
}

export interface RoundView<P extends string = string> {
  round: Round;
  matches: MatchView<P>[];
  played: number;
}

export interface View<P extends string = string> {
  /** The draw is done: the league has matches. */
  drawn: boolean;
  table: StandingsRow<P>[];
  rounds: RoundView<P>[];
  /**
   * The round the page opens: the last one started, or the next once that one is finished.
   * Matches left behind in earlier rounds don't hold it back: they are in `pending`.
   */
  currentRound: number | undefined;
  /** Matches past their recommended day without a result, oldest round first. */
  pending: MatchView<P>[];
  latest: MatchView<P>[];
  bracket: Bracket<P>;
}

export function buildView<P extends string>(tournament: Tournament<P>, now: number): View<P> {
  const standing = standings(tournament);
  const knockouts = bracket(tournament, standing, now);
  const leagueDeadline = leagueDeadlineOf(tournament);
  const rounds = tournament.rounds.map((round) => {
    const matches = tournament.matches
      .filter((match) => match.round === round.number)
      .map((match) => ({
        match,
        status: leagueStatus(
          startOf(match, tournament.rounds),
          match.result !== undefined,
          now,
          tournament.windowHours,
          leagueDeadline,
        ),
        moved: match.start !== undefined && match.start !== round.start,
      }));
    return { round, matches, played: matches.filter((m) => m.match.result !== undefined).length };
  });

  const hasStarted = ({ round, matches }: RoundView<P>) =>
    round.start !== undefined
      ? toMillis(round.start) <= now
      : matches.some((m) => !['unscheduled', 'upcoming'].includes(m.status.kind));
  const last = rounds.findLastIndex(hasStarted);
  const lastStarted = rounds[last];
  const finished = lastStarted !== undefined && lastStarted.played === lastStarted.matches.length;
  const current = lastStarted && !finished ? lastStarted : (rounds[last + 1] ?? lastStarted);

  return {
    drawn: tournament.matches.length > 0,
    table: afterPlayoff(standing, knockouts.playoff),
    rounds,
    currentRound: current?.round.number,
    pending: rounds
      .flatMap((r) => r.matches)
      .filter((m) => m.status.kind === 'late' || m.status.kind === 'overdue'),
    latest: latestResults(rounds, tournament.rounds),
    bracket: knockouts,
  };
}

/** Inside the shared place at the cut, whoever won the play-off goes above whoever lost it. */
function afterPlayoff<P extends string>(
  table: StandingsRow<P>[],
  { state, out }: Playoff<P>,
): StandingsRow<P>[] {
  if (state !== 'done') return table;
  const lost = (row: StandingsRow<P>) => Number(out.includes(row.player));
  return [...table].sort((a, b) => b.points - a.points || lost(a) - lost(b));
}

/** The most recent results first, by when they were played, else by start time. */
export function latestResults<P extends string>(
  rounds: readonly RoundView<P>[],
  allRounds: readonly Round[],
  count = 6,
): MatchView<P>[] {
  const startMs = (view: MatchView<P>) => {
    const start = view.match.playedAt ?? startOf(view.match, allRounds);
    return start === undefined ? 0 : toMillis(start);
  };
  return rounds
    .flatMap((round) => round.matches)
    .filter((view) => view.match.result !== undefined)
    .sort((a, b) => startMs(b) - startMs(a) || b.match.id.localeCompare(a.match.id))
    .slice(0, count);
}
