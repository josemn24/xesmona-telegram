// Checks on the data file that depend on the current time (ADR 0021): a game may be announced
// late, but not after its round or stage has started.
import { leagueDeadlineOf, matchStatus, startOf, toMillis } from './time';
import type { Stage, StartTime, TieId, Tournament } from './types';

/** A message's link: `t.me/c/<chat>/<message>`, with the topic in between in a group with topics. */
export const GAME_LINK = /^https:\/\/t\.me\/(c\/\d+|(?!c\/)\w+)(\/\d+)?\/\d+$/;

const STAGE_TIES: Record<Stage, TieId[]> = {
  quarter: ['qf1', 'qf2', 'qf3', 'qf4'],
  semi: ['sf1', 'sf2'],
  final: ['final'],
};

const started = (start: StartTime | undefined, now: number) =>
  start !== undefined && toMillis(start) <= now;

/**
 * The rounds and knockout stages without a game that need one by `now`: one of their matches
 * or ties has started, or has a result. Empty when every game is announced in time.
 */
export function missingGames(
  tournament: Pick<Tournament, 'rounds' | 'matches' | 'knockout'>,
  now: number,
): string[] {
  const missing: string[] = [];
  for (const round of tournament.rounds) {
    if (round.game !== undefined) continue;
    const matches = tournament.matches.filter((match) => match.round === round.number);
    const due = matches.some(
      (match) => match.result !== undefined || started(startOf(match, tournament.rounds), now),
    );
    if (due) missing.push(`round ${round.number}`);
  }
  for (const [stage, ids] of Object.entries(STAGE_TIES) as [Stage, TieId[]][]) {
    const settings = tournament.knockout.stages[stage];
    if (settings.game !== undefined) continue;
    const due = ids.some((id) => {
      const tie = tournament.knockout.ties[id];
      return (
        (tie?.games?.length ?? 0) > 0 ||
        tie?.noShow !== undefined ||
        started(tie?.start ?? settings.start, now)
      );
    });
    if (due) missing.push(`${stage} stage`);
  }
  return missing;
}

/**
 * Dates that contradict the format: a league match that starts, or was played, once the league
 * is closed; one played before its start or in the future; the league closing after the
 * quarter-finals start; and a tie closed by its deadline before it has passed.
 */
export function dateProblems(
  tournament: Pick<
    Tournament,
    'rounds' | 'matches' | 'knockout' | 'leagueDeadline' | 'windowHours'
  >,
  now: number,
): string[] {
  const problems: string[] = [];
  const { rounds, matches, knockout, windowHours } = tournament;
  const closes = leagueDeadlineOf(tournament);
  for (const { number, start } of rounds) {
    if (closes !== undefined && start !== undefined && toMillis(start) >= closes) {
      problems.push(`round ${number} starts after the league closes`);
    }
  }
  for (const match of matches) {
    if (closes !== undefined && match.start !== undefined && toMillis(match.start) >= closes) {
      problems.push(`${match.id} starts after the league closes`);
    }
    if (match.playedAt === undefined) continue;
    const playedAt = toMillis(match.playedAt);
    const start = startOf(match, rounds);
    if (match.result === undefined) problems.push(`${match.id} was played but has no result`);
    if (start === undefined || playedAt < toMillis(start)) {
      problems.push(`${match.id} was played before its start`);
    }
    if (playedAt > now) problems.push(`${match.id} was played in the future`);
    if (closes !== undefined && playedAt > closes) {
      problems.push(`${match.id} was played after the league closed`);
    }
  }
  for (const [stage, ids] of Object.entries(STAGE_TIES) as [Stage, TieId[]][]) {
    for (const id of ids) {
      const tie = knockout.ties[id];
      const start = tie?.start ?? knockout.stages[stage].start;
      if (closes !== undefined && start !== undefined && toMillis(start) < closes) {
        problems.push(`${id} starts before the league closes`);
      }
      if (tie?.deadlinePassed && matchStatus(start, false, now, windowHours).kind !== 'overdue') {
        problems.push(`${id} is closed before its deadline`);
      }
    }
  }
  return problems;
}
