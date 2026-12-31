// The play-off for the last places in the top 8 (ADR 0021): players level on points share their
// place, so when 8th and 9th are level, everyone on those points plays for the places left.
// Every tie knocks one player out, until as many are left as there are places. Pairings are
// computed, never written down.
import { leagueComplete, type StandingsRow } from './standings';
import { decideTie, nextFirst, type TieState } from './tie';
import type { MatchStatus } from './time';
import { PLAYOFF_TIES, type CompetitiveGame, type PlayoffTieId, type Tournament } from './types';

export const QUALIFIERS = 8;

export interface PlayoffTie<P extends string = string> extends TieState<P> {
  id: PlayoffTieId;
  /** 1-based: a round is drawn once the one before is over. */
  round: number;
  home: P;
  away: P;
  status: MatchStatus;
}

export interface Playoff<P extends string = string> {
  /**
   * `none`: not needed; `provisional`: it would be, if the league ended now; `dice`: its players
   * are level on the opponents' points too, so the pairings wait for the dice; then `playing`
   * and `done`.
   */
  state: 'none' | 'provisional' | 'dice' | 'playing' | 'done';
  game?: CompetitiveGame;
  /** In the top 8 on points alone, best first; provisional until the league ends. */
  direct: readonly P[];
  /** The players level at the cut, best first, and the places they play for. */
  group: readonly P[];
  places: number;
  ties: PlayoffTie<P>[];
  /** Ties of later rounds, whose players aren't known yet. */
  toDraw: number;
  /** Still in, with no tie in the current round. */
  resting: readonly P[];
  /** Who won a place, best first; empty until it is over. */
  through: readonly P[];
  out: readonly P[];
}

/** Players who only the dice can separate: they have the same rank. */
export function levelGroups<P extends string>(rows: readonly StandingsRow<P>[]): P[][] {
  const groups = new Map<number, P[]>();
  for (const { rank, player } of rows) groups.set(rank, [...(groups.get(rank) ?? []), player]);
  return [...groups.values()].filter((group) => group.length > 1);
}

/**
 * The next round's pairings, from the players left, best first. The lowest-ranked play, as few
 * as needed, the best of them against the worst; the rest go through the round.
 */
export function pairRound<P extends string>(left: readonly P[], places: number): [P, P][] {
  const count = Math.min(left.length - places, Math.floor(left.length / 2));
  if (count <= 0) return [];
  const playing = left.slice(-2 * count);
  return Array.from({ length: count }, (_, i): [P, P] => [
    playing[i]!,
    playing[playing.length - 1 - i]!,
  ]);
}

export function playoff<P extends string>(
  tournament: Pick<Tournament<P>, 'matches' | 'playoff' | 'windowHours'>,
  table: readonly StandingsRow<P>[],
  now: number,
): Playoff<P> {
  const result: Playoff<P> = {
    state: 'none',
    ...(tournament.playoff.game && { game: tournament.playoff.game }),
    direct: [],
    group: [],
    places: 0,
    ties: [],
    toDraw: 0,
    resting: [],
    through: [],
    out: [],
  };
  // Before the first result the table is only the list of players.
  if (!tournament.matches.some((match) => match.result !== undefined)) return result;
  const cut = table[QUALIFIERS - 1]?.points;
  if (cut === undefined || table[QUALIFIERS]?.points !== cut) {
    return { ...result, direct: table.slice(0, QUALIFIERS).map((row) => row.player) };
  }

  const level = table.filter((row) => row.points === cut);
  const group = level.map((row) => row.player);
  result.direct = table.filter((row) => row.points > cut).map((row) => row.player);
  result.group = group;
  const places = (result.places = QUALIFIERS - result.direct.length);
  if (!leagueComplete(tournament.matches)) return { ...result, state: 'provisional' };
  if (levelGroups(level).length > 0) return { ...result, state: 'dice' };

  const { playoff: settings, windowHours } = tournament;
  let left: P[] = group;
  for (let round = 1; left.length > places; round++) {
    const pairs = pairRound(left, places);
    const ties = pairs.map(([home, away], i): PlayoffTie<P> => {
      const id = PLAYOFF_TIES[result.ties.length + i];
      if (!id) throw new Error('the play-off has more ties than it can record');
      const record = settings.ties[id] ?? {};
      const start = record.start ?? settings.start;
      const games = record.games ?? [];
      return {
        id,
        round,
        home,
        away,
        games,
        nextFirst: nextFirst(games),
        ...decideTie(home, away, record, start, now, windowHours),
        ...(start && { start }),
        ...(settings.game && { game: settings.game }),
      };
    });
    result.ties.push(...ties);
    const lost = new Set(
      ties.flatMap(({ home, away, winner }) =>
        winner === undefined ? [] : [winner === home ? away : home],
      ),
    );
    result.out = group.filter((player) => result.out.includes(player) || lost.has(player));
    if (lost.size < ties.length) {
      const playing = new Set(pairs.flat());
      return {
        ...result,
        state: 'playing',
        toDraw: left.length - places - ties.length,
        resting: left.filter((player) => !playing.has(player)),
      };
    }
    left = left.filter((player) => !lost.has(player));
  }
  return { ...result, state: 'done', through: left };
}
