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

  it('breaks a tie on points by the match between the two, before the opponents’ points', () => {
    // a 3 and b 3; b's opponents have more points, but a beat b.
    const rows = table(
      ['a', 'b', 'x', 'y'],
      [m('a', 'b', 'home'), m('b', 'x', 'home'), m('x', 'y', 'draw')],
    );
    expect(rowOf(rows, 'b').opponentsPoints).toBeGreaterThan(rowOf(rows, 'a').opponentsPoints);
    expect(order(rows)).toEqual(['a', 'b', 'x', 'y']);
    expect(rows.map((r) => r.position)).toEqual([1, 2, 3, 4]);
  });

  it("breaks a tie between players who didn't meet by the opponents' points", () => {
    const rows = table(
      ['a', 'b', 'c', 'd', 'e'],
      [m('a', 'c', 'home'), m('b', 'd', 'home'), m('c', 'd', 'draw'), m('c', 'e', 'home')],
    );
    expect(rowOf(rows, 'a').points).toBe(rowOf(rows, 'b').points);
    expect(order(rows).indexOf('a')).toBeLessThan(order(rows).indexOf('b'));
  });

  it('then by wins, and shares places nothing separates', () => {
    const rows = table(
      ['a', 'b', 'z', 'w1', 'w2', 'v1', 'v2', 'v3'],
      [
        m('a', 'z', 'home'),
        m('w1', 'a', 'home'),
        m('w2', 'a', 'home'),
        m('b', 'v1', 'draw'),
        m('b', 'v2', 'draw'),
        m('b', 'v3', 'draw'),
        m('v1', 'z', 'home'),
      ],
    );
    const a = rowOf(rows, 'a');
    const b = rowOf(rows, 'b');
    expect([a.points, a.opponentsPoints, a.won]).toEqual([3, 6, 1]);
    expect([b.points, b.opponentsPoints, b.won]).toEqual([3, 6, 0]);
    expect(a.position).toBeLessThan(b.position);
    expect(a.shared).toBe(false);
    // w1 and w2: same points, opponents' points and wins, and they didn't meet.
    expect(rowOf(rows, 'w1').position).toBe(rowOf(rows, 'w2').position);
    expect(rowOf(rows, 'w1').shared && rowOf(rows, 'w2').shared).toBe(true);
  });

  it('uses a mini-table when three tied players all met', () => {
    const rows = table(
      ['a', 'b', 'c', 'x', 'y', 'z'],
      [
        m('a', 'b', 'home'),
        m('a', 'c', 'home'),
        m('b', 'c', 'home'),
        m('c', 'x', 'home'),
        m('c', 'y', 'home'),
        m('b', 'z', 'home'),
      ],
    );
    expect(['a', 'b', 'c'].map((id) => rowOf(rows, id).points)).toEqual([6, 6, 6]);
    expect(order(rows).slice(0, 3)).toEqual(['a', 'b', 'c']);
    expect(rows.slice(0, 3).map((r) => r.position)).toEqual([1, 2, 3]);
  });

  it("skips the mini-table when the tied players didn't all meet", () => {
    // a, b and c on 3 points; a beat b, but c met neither: the opponents' points decide.
    const rows = table(
      ['a', 'b', 'c', 'd', 'e'],
      [m('a', 'b', 'home'), m('c', 'd', 'home'), m('b', 'e', 'home'), m('d', 'e', 'home')],
    );
    expect(['a', 'b', 'c'].map((id) => rowOf(rows, id).points)).toEqual([3, 3, 3]);
    // Opponents' points: a 3 (b), b 3 (a 3 + e 0), c 3 (d). All equal; wins equal: shared.
    expect(['a', 'b', 'c'].map((id) => rowOf(rows, id).position)).toEqual([1, 1, 1]);
  });

  it("follows the organiser's order for a tie nothing else breaks", () => {
    const players = ['a', 'b', 'x1', 'x2'];
    const matches = [m('a', 'x1', 'home'), m('b', 'x2', 'home')];
    expect(
      table(players, matches)
        .slice(0, 2)
        .every((r) => r.shared && r.position === 1),
    ).toBe(true);
    const ordered = table(players, matches, [['b', 'a']]);
    expect(order(ordered).slice(0, 2)).toEqual(['b', 'a']);
    expect(ordered.slice(0, 2).map((r) => [r.position, r.shared])).toEqual([
      [1, false],
      [2, false],
    ]);
  });
});

describe('leagueComplete', () => {
  it('is true once every match has a result', () => {
    expect(leagueComplete([m('a', 'b', 'home'), m('c', 'd')])).toBe(false);
    expect(leagueComplete([m('a', 'b', 'home'), m('c', 'd', { noShow: 'both' })])).toBe(true);
    expect(leagueComplete([])).toBe(false);
  });
});
