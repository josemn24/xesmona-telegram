import { describe, expect, it } from 'vitest';
import { pairRound, playoff, QUALIFIERS } from './playoff';
import type { StandingsRow } from './standings';
import { PLAYOFF_TIES, type Match, type PlayoffTieId, type TieRecord } from './types';

const HOUR = 3_600_000;
const START = '2027-01-03T21:00:00+01:00';
const now = Date.parse(START) + HOUR;

/** `above` players over the cut, `level` on the same points at it, then the rest up to `total`. */
const rows = (above: number, level: number, total = 12, dice = false): StandingsRow[] =>
  Array.from({ length: total }, (_, i) => {
    const inGroup = i >= above && i < above + level;
    return {
      player: `p${i + 1}`,
      played: 6,
      won: 0,
      drawn: 0,
      lost: 0,
      points: inGroup ? 50 : 100 - i - (i < above ? 0 : 60),
      opponentsPoints: 0,
      position: inGroup ? above + 1 : i + 1,
      shared: inGroup,
      rank: inGroup && dice ? above + 1 : i + 1,
    };
  });

const over: Match[] = [{ id: 'm1', round: 1, home: 'p1', away: 'p2', result: 'home' }];
const data = (ties: Partial<Record<PlayoffTieId, TieRecord>> = {}, matches = over) => ({
  matches,
  windowHours: 24,
  playoff: { game: 'four' as const, start: START, ties },
});
const home: TieRecord = { games: [{ result: 'home' }] };
const away: TieRecord = { games: [{ result: 'away' }] };
const pairs = (p: ReturnType<typeof playoff>) => p.ties.map((t) => [t.id, t.round, t.home, t.away]);

describe('pairRound', () => {
  it('plays only the ties needed, among the lowest-ranked, best against worst', () => {
    expect(pairRound(['a', 'b'], 1)).toEqual([['a', 'b']]);
    expect(pairRound(['a', 'b', 'c', 'd'], 1)).toEqual([
      ['a', 'd'],
      ['b', 'c'],
    ]);
    expect(pairRound(['a', 'b', 'c', 'd', 'e'], 1)).toEqual([
      ['b', 'e'],
      ['c', 'd'],
    ]);
    expect(pairRound(['a', 'b', 'c', 'd', 'e', 'f'], 5)).toEqual([['e', 'f']]);
    expect(pairRound(['a', 'b'], 2)).toEqual([]);
  });
});

describe('playoff', () => {
  it("isn't needed when 8th and 9th differ on points, or before any result", () => {
    expect(playoff(data(), rows(5, 3), now)).toMatchObject({ state: 'none', group: [] });
    expect(playoff(data(), rows(5, 3), now).direct).toHaveLength(8);
    const unplayed = { id: 'm1', round: 1, home: 'p1', away: 'p2' };
    expect(playoff(data({}, [unplayed]), rows(0, 12), now)).toMatchObject({
      state: 'none',
      direct: [],
    });
  });

  it('names who would play it, without pairings, before the league ends', () => {
    const matches = [...over, { id: 'm2', round: 1, home: 'p3', away: 'p4' }];
    const p = playoff(data({ po1: home }, matches), rows(7, 2), now);
    expect(p).toMatchObject({ state: 'provisional', group: ['p8', 'p9'], places: 1, ties: [] });
  });

  it('waits for the dice when its players are level on everything', () => {
    expect(playoff(data({ po1: home }), rows(7, 2, 12, true), now)).toMatchObject({
      state: 'dice',
      ties: [],
    });
  });

  it('settles two players for one place in one tie', () => {
    const open = playoff(data(), rows(7, 2), now);
    expect(open).toMatchObject({ state: 'playing', toDraw: 0, through: [] });
    expect(open.ties[0]).toMatchObject({ game: 'four', nextFirst: 'home' });
    expect(open.ties[0]!.status.kind).toBe('open');
    expect(playoff(data({ po1: away }), rows(7, 2), now)).toMatchObject({
      state: 'done',
      through: ['p9'],
      out: ['p8'],
    });
  });

  it('draws the next round once the one before is over: four for one place', () => {
    const first = playoff(data({ po1: away }), rows(7, 4), now);
    expect(first).toMatchObject({ state: 'playing', toDraw: 1, out: ['p8'] });
    expect(pairs(first)).toEqual([
      ['po1', 1, 'p8', 'p11'],
      ['po2', 1, 'p9', 'p10'],
    ]);
    const second = playoff(data({ po1: away, po2: home }), rows(7, 4), now);
    expect(pairs(second)[2]).toEqual(['po3', 2, 'p9', 'p11']);
    expect(second.toDraw).toBe(0);
  });

  it('takes three rounds for five players and one place', () => {
    const p = playoff(data({ po1: home, po2: home, po3: home, po4: home }), rows(7, 5), now);
    expect(pairs(p)).toEqual([
      ['po1', 1, 'p9', 'p12'],
      ['po2', 1, 'p10', 'p11'],
      ['po3', 2, 'p9', 'p10'],
      ['po4', 3, 'p8', 'p9'],
    ]);
    expect(p).toMatchObject({ state: 'done', through: ['p8'] });
  });

  it('settles six players for two places, and rests four of six for five', () => {
    const two = playoff(data({ po1: home, po2: home, po3: home, po4: away }), rows(6, 6), now);
    expect(two).toMatchObject({ state: 'done', through: ['p7', 'p9'] });
    const five = playoff(data(), rows(3, 6), now);
    expect(pairs(five)).toEqual([['po1', 1, 'p8', 'p9']]);
    expect(five.resting).toEqual(['p4', 'p5', 'p6', 'p7']);
  });

  it('replays draws, and closes a tie by a no-show or a confirmed deadline', () => {
    const drawn = playoff(data({ po1: { games: [{ result: 'draw' }] } }), rows(7, 2), now);
    expect(drawn.ties[0]).toMatchObject({ nextFirst: 'away', status: { kind: 'open' } });
    expect(playoff(data({ po1: { noShow: 'home' } }), rows(7, 2), now).through).toEqual(['p9']);
    const late = Date.parse(START) + 25 * HOUR;
    expect(playoff(data(), rows(7, 2), late).ties[0]!.status.kind).toBe('overdue');
    const closed = data({ po1: { deadlinePassed: true } });
    expect(playoff(closed, rows(7, 2), late).through).toEqual(['p8']);
    expect(playoff(closed, rows(7, 2), now).state).toBe('playing');
  });

  it('fills the top 8 from any tie at the cut, in 4 ties and 3 rounds at most with 12', () => {
    let cases = 0;
    for (const total of [12, 14, 16, 18]) {
      for (let above = 0; above < QUALIFIERS; above++) {
        for (let level = QUALIFIERS + 1 - above; above + level <= total; level++) {
          for (const record of [home, away]) {
            const ties = Object.fromEntries(PLAYOFF_TIES.map((id) => [id, record]));
            const p = playoff(data(ties), rows(above, level, total), now);
            const label = `${level} for ${QUALIFIERS - above} of ${total}`;
            expect(p.state, label).toBe('done');
            expect(p.direct.length + p.through.length, label).toBe(QUALIFIERS);
            expect(p.ties.length, label).toBe(above + level - QUALIFIERS);
            expect(new Set([...p.through, ...p.out]), label).toEqual(new Set(p.group));
            if (total === 12) {
              expect(p.ties.length, label).toBeLessThanOrEqual(4);
              expect(p.ties.at(-1)!.round, label).toBeLessThanOrEqual(3);
            }
            cases++;
          }
        }
      }
    }
    expect(cases).toBeGreaterThan(100);
  });
});
