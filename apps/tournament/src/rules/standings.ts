// The league table (ADR 0021): 3 points for a win, 1 for a draw, 0 for a loss; a forfeit is a
// win for the player who showed up, and a loss for both when neither did. Matches without a
// result don't count.
import type { Match, Result, Tournament } from './types';

type Outcome = 'won' | 'drawn' | 'lost';

/** What a result means for each side. */
export function outcomes(result: Result): { home: Outcome; away: Outcome } {
  if (result === 'home') return { home: 'won', away: 'lost' };
  if (result === 'away') return { home: 'lost', away: 'won' };
  if (result === 'draw') return { home: 'drawn', away: 'drawn' };
  if (result.noShow === 'home') return { home: 'lost', away: 'won' };
  if (result.noShow === 'away') return { home: 'won', away: 'lost' };
  return { home: 'lost', away: 'lost' };
}

const POINTS: Record<Outcome, number> = { won: 3, drawn: 1, lost: 0 };

export interface StandingsRow<P extends string = string> {
  player: P;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points: number;
  /** The sum of the points of the opponents met so far (Buchholz). */
  opponentsPoints: number;
  /** 1-based; players level on points share it. */
  position: number;
  shared: boolean;
  /**
   * 1-based place in the order used for pairings and seeds: points, the opponents' points, then
   * the dice. Players only the dice can still separate have the same rank.
   */
  rank: number;
}

type Played<P extends string> = Match<P> & { result: Result };

const isPlayed = <P extends string>(match: Match<P>): match is Played<P> =>
  match.result !== undefined;

/** Every league match has a result: the table is final. */
export function leagueComplete(matches: readonly Match[]): boolean {
  return matches.length > 0 && matches.every(isPlayed);
}

/**
 * The table, best first. Only points give places: players level on them share theirs. Inside a
 * shared place the rows go by the opponents' points, then by the dice in the data file, which
 * sets pairings and seeds but knocks nobody out.
 */
export function standings<P extends string>(
  tournament: Pick<Tournament<P>, 'players' | 'matches' | 'tiebreaks'>,
): StandingsRow<P>[] {
  const played = tournament.matches.filter(isPlayed);
  const rows = new Map<P, StandingsRow<P>>(
    tournament.players.map(({ id }) => [
      id,
      {
        player: id,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        points: 0,
        opponentsPoints: 0,
        position: 0,
        shared: false,
        rank: 0,
      },
    ]),
  );
  const row = (id: P) => {
    const found = rows.get(id);
    if (!found) throw new Error(`unknown player: ${id}`);
    return found;
  };

  for (const match of played) {
    const result = outcomes(match.result);
    for (const side of ['home', 'away'] as const) {
      const r = row(match[side]);
      r.played += 1;
      r[result[side]] += 1;
      r.points += POINTS[result[side]];
    }
  }
  for (const match of played) {
    row(match.home).opponentsPoints += row(match.away).points;
    row(match.away).opponentsPoints += row(match.home).points;
  }

  const byPoints = (a: StandingsRow<P>, b: StandingsRow<P>) =>
    b.points - a.points || b.opponentsPoints - a.opponentsPoints;
  const sorted = [...rows.values()].sort(byPoints);
  const table: StandingsRow<P>[] = [];
  while (table.length < sorted.length) {
    const first = sorted[table.length]!;
    const level = sorted.filter((r) => byPoints(first, r) === 0);
    const dice = tournament.tiebreaks.find((list) => level.every((r) => list.includes(r.player)));
    if (dice) level.sort((a, b) => dice.indexOf(a.player) - dice.indexOf(b.player));
    const from = table.length + 1;
    level.forEach((r, i) => (r.rank = dice ? from + i : from));
    table.push(...level);
  }
  for (const r of table) {
    r.position = table.findIndex((other) => other.points === r.points) + 1;
    r.shared = table.some((other) => other !== r && other.points === r.points);
  }
  return table;
}
