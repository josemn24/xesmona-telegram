// One tie, in the knockouts or in the play-off before them (ADR 0021): one game, home (the
// better-placed player) moves first, a draw is replayed with the other player moving first, and
// if the deadline passes without a winner the better-placed player goes through, once the
// organiser confirms it: the result may only be waiting to be written down.
import { matchStatus, type MatchStatus } from './time';
import type { CompetitiveGame, Side, StartTime, TieGame, TieRecord } from './types';

/** What a tie shows once both players are known. */
export interface TieState<P extends string = string> {
  game?: CompetitiveGame;
  home?: P;
  away?: P;
  start?: StartTime;
  games: readonly TieGame[];
  winner?: P;
  decidedBy?: 'game' | 'noShow' | 'deadline';
  /** Who moves first in the next game: draws are replayed with the other player first. */
  nextFirst: Side;
}

export const nextFirst = (games: readonly TieGame[]): Side =>
  games.length % 2 === 0 ? 'home' : 'away';

/** Who goes through between two known players, and where their tie stands at `now`. */
export function decideTie<P extends string>(
  home: P,
  away: P,
  record: TieRecord,
  start: StartTime | undefined,
  now: number,
  windowHours: number,
): Pick<TieState<P>, 'winner' | 'decidedBy'> & { status: MatchStatus } {
  const status = matchStatus(start, false, now, windowHours);
  const played = matchStatus(start, true, now, windowHours);
  const decisive = record.games?.find((game) => game.result !== 'draw')?.result;
  if (record.noShow) {
    return {
      winner: record.noShow === 'home' ? away : home,
      decidedBy: 'noShow',
      status: played,
    };
  }
  if (decisive) {
    return { winner: decisive === 'home' ? home : away, decidedBy: 'game', status: played };
  }
  if (record.deadlinePassed && status.kind === 'overdue') {
    return { winner: home, decidedBy: 'deadline', status: played };
  }
  return { status };
}
