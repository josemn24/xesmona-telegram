// Checks on the data file that depend on the current time (ADR 0021): a game may be announced
// late, but not after its round or stage has started.
import { startOf, toMillis } from './time';
import type { Stage, StartTime, TieId, Tournament } from './types';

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
