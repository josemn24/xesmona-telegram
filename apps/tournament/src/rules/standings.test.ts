import { describe, expect, it } from 'vitest';
import { leagueComplete, standings } from './standings';
import type { Match, Result } from './types';

let next = 0;
const m = (home: string, away: string, result?: Result): Match => ({
  id: `m${++next}`,
  round: 1,
  home,
  away,
  ...(result !== undefined && { result }),
});
const table = (ids: string[], matches: Match[], tiebreaks: string[][] = []) =>
  standings({ players: ids.map((id) => ({ id, name: id })), matches, tiebreaks });
const order = (rows: { player: string }[]) => rows.map((r) => r.player);
const rowOf = (rows: ReturnType<typeof table>, id: string) => rows.find((r) => r.player === id)!;

describe('standings', () => {
  it('counts wins, draws and losses as 3, 1 and 0 points', () => {
    const rows = table(
      ['a', 'b', 'c'],
      [m('a', 'b', 'home'), m('b', 'c', 'draw'), m('c', 'a', 'away')],
    );
    expect(rowOf(rows, 'a')).toMatchObject({ played: 2, won: 2, drawn: 0, lost: 0, points: 6 });
    expect(rowOf(rows, 'b')).toMatchObject({ played: 2, won: 0, drawn: 1, lost: 1, points: 1 });
    expect(rowOf(rows, 'c')).toMatchObject({ played: 2, won: 0, drawn: 1, lost: 1, points: 1 });
    expect(order(rows)[0]).toBe('a');
  });

  it('treats every kind of forfeit', () => {
    const rows = table(
      ['a', 'b', 'c', 'd', 'e', 'f'],
      [
        m('a', 'b', { noShow: 'home' }), // a didn't show up: b wins
        m('c', 'd', { noShow: 'away' }), // d didn't show up: c wins
        m('e', 'f', { noShow: 'both' }), // a loss for both
      ],
    );
    expect(rowOf(rows, 'a')).toMatchObject({ played: 1, lost: 1, points: 0 });
    expect(rowOf(rows, 'b')).toMatchObject({ played: 1, won: 1, points: 3 });
    expect(rowOf(rows, 'c')).toMatchObject({ played: 1, won: 1, points: 3 });
    expect(rowOf(rows, 'd')).toMatchObject({ played: 1, lost: 1, points: 0 });
    expect(rowOf(rows, 'e')).toMatchObject({ played: 1, lost: 1, points: 0 });
    expect(rowOf(rows, 'f')).toMatchObject({ played: 1, lost: 1, points: 0 });
  });

  it("doesn't count matches without a result", () => {
    const rows = table(['a', 'b'], [m('a', 'b')]);
    expect(rows.every((r) => r.played === 0 && r.points === 0)).toBe(true);
    expect(rows.every((r) => r.position === 1 && r.shared)).toBe(true);
  });

  it('adds up the points of the opponents met', () => {
    const rows = table(['a', 'b', 'c'], [m('a', 'b', 'home'), m('b', 'c', 'home')]);
    // a 3, b 3, c 0: a met b; b met a and c.
    expect(rowOf(rows, 'a').opponentsPoints).toBe(3);
    expect(rowOf(rows, 'b').opponentsPoints).toBe(3);
    expect(rowOf(rows, 'c').opponentsPoints).toBe(3);
  });

  it('shares the place of players level on points, even if one beat the other', () => {
    // a and b on 3 points; a beat b, but b's opponents have more points, so b is listed first.
    const rows = table(
      ['a', 'b', 'x', 'y'],
      [m('a', 'b', 'home'), m('b', 'x', 'home'), m('x', 'y', 'draw')],
    );
    expect(order(rows).slice(0, 2)).toEqual(['b', 'a']);
    expect(rows.map((r) => [r.position, r.shared])).toEqual([
      [1, true],
      [1, true],
      [3, true],
      [3, true],
    ]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
  });

  it('ranks players level on the opponents’ points too by the dice, still sharing the place', () => {
    const players = ['a', 'b', 'x1', 'x2'];
    const matches = [m('a', 'x1', 'home'), m('b', 'x2', 'home')];
    const level = table(players, matches);
    expect(level.map((r) => r.rank)).toEqual([1, 1, 3, 3]);
    const rolled = table(players, matches, [['b', 'a']]);
    expect(order(rolled).slice(0, 2)).toEqual(['b', 'a']);
    expect(rolled.map((r) => r.rank)).toEqual([1, 2, 3, 3]);
    expect(rolled.map((r) => r.position)).toEqual([1, 1, 3, 3]);
  });

  it('ignores dice that leave out someone level', () => {
    const rows = table(['a', 'b', 'c'], [], [['b', 'a']]);
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 1]);
  });
});

describe('leagueComplete', () => {
  it('is true once every match has a result', () => {
    expect(leagueComplete([m('a', 'b', 'home'), m('c', 'd')])).toBe(false);
    expect(leagueComplete([m('a', 'b', 'home'), m('c', 'd', { noShow: 'both' })])).toBe(true);
    expect(leagueComplete([])).toBe(false);
  });
});
