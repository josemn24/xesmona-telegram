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
  /** 1-based; rows the tiebreakers can't separate share it. */
  position: number;
  shared: boolean;
}

type Played<P extends string> = Match<P> & { result: Result };

const isPlayed = <P extends string>(match: Match<P>): match is Played<P> =>
  match.result !== undefined;

/** Every league match has a result: the table is final. */
export function leagueComplete(matches: readonly Match[]): boolean {
  return matches.length > 0 && matches.every(isPlayed);
}

/**
 * The table, sorted by the tiebreakers in order: points; points in the matches between the tied
 * players (only if they all met each other); the opponents' points; wins; then the organiser's
 * order from the data file. Players still tied share their place.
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

  const headToHead = headToHeadPoints(played, [...rows.values()]);
  const compare = (a: StandingsRow<P>, b: StandingsRow<P>): number =>
    b.points - a.points ||
    (headToHead.get(b.player) ?? 0) - (headToHead.get(a.player) ?? 0) ||
    b.opponentsPoints - a.opponentsPoints ||
    b.won - a.won ||
    organiserOrder(tournament.tiebreaks, a.player, b.player);

  const sorted = [...rows.values()].sort(compare);
  sorted.forEach((current, i) => {
    const previous = sorted[i - 1];
    if (previous && compare(previous, current) === 0) {
      current.position = previous.position;
      previous.shared = current.shared = true;
    } else {
      current.position = i + 1;
    }
  });
  return sorted;
}

/**
 * For each group of players level on points, the points each took in the matches among them:
 * a mini-table, used only when every pair in the group met. Players outside such a group get
 * nothing, which leaves them to the next tiebreaker.
 */
function headToHeadPoints<P extends string>(
  played: readonly Played<P>[],
  rows: readonly StandingsRow<P>[],
): Map<P, number> {
  const result = new Map<P, number>();
  const groups = new Map<number, P[]>();
  for (const r of rows) groups.set(r.points, [...(groups.get(r.points) ?? []), r.player]);

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const members = new Set(group);
    const among = played.filter((m) => members.has(m.home) && members.has(m.away));
    const met = new Set(among.map((m) => pairKey(m.home, m.away)));
    const allMet = group.every((a, i) => group.slice(i + 1).every((b) => met.has(pairKey(a, b))));
    if (!allMet) continue;
    for (const match of among) {
      const outcome = outcomes(match.result);
      for (const side of ['home', 'away'] as const) {
        const player = match[side];
        result.set(player, (result.get(player) ?? 0) + POINTS[outcome[side]]);
      }
    }
  }
  return result;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** The organiser's order: negative when a goes above b, 0 when no list names both. */
function organiserOrder<P extends string>(lists: readonly (readonly P[])[], a: P, b: P): number {
  for (const list of lists) {
    const i = list.indexOf(a);
    const j = list.indexOf(b);
    if (i !== -1 && j !== -1) return i - j;
  }
  return 0;
}
