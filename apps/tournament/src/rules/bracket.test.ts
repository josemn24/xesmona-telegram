import { describe, expect, it } from 'vitest';
import { bracket } from './bracket';
import type { StandingsRow } from './standings';
import type { Match, TieId, TieRecord, Tournament } from './types';

const HOUR = 3_600_000;
const QF_START = '2027-01-25T20:00:00+01:00';
const now = Date.parse(QF_START) + 2 * HOUR;

/**
 * Ten players, p1 first, on different points except those in `level`, who share the first one's;
 * with `dice`, nothing else separates them either.
 */
const rows = (level: number[] = [], dice = false): StandingsRow[] =>
  Array.from({ length: 10 }, (_, i) => ({
    player: `p${i + 1}`,
    played: 7,
    won: 0,
    drawn: 0,
    lost: 0,
    points: 20 - (level.includes(i + 1) ? level[0]! - 1 : i),
    opponentsPoints: 0,
    position: level.includes(i + 1) ? level[0]! : i + 1,
    shared: level.includes(i + 1),
    rank: dice && level.includes(i + 1) ? level[0]! : i + 1,
  }));

const done: Match[] = [{ id: 'm1', round: 1, home: 'p1', away: 'p2', result: 'home' }];
const pending: Match[] = [...done, { id: 'm2', round: 1, home: 'p3', away: 'p4' }];

const data = (
  ties: Partial<Record<TieId, TieRecord>> = {},
  matches = done,
  playoff: Tournament['playoff'] = { ties: {} },
): Pick<Tournament, 'matches' | 'playoff' | 'knockout' | 'windowHours'> => ({
  matches,
  playoff,
  windowHours: 24,
  knockout: {
    stages: {
      quarter: { game: 'four', start: QF_START },
      semi: { game: 'walls', start: '2027-01-27T20:00:00+01:00' },
      final: { game: 'fleet' },
    },
    ties,
  },
});

const tie = (b: ReturnType<typeof bracket>, id: TieId) => b.ties.find((t) => t.id === id)!;
const sides = (b: ReturnType<typeof bracket>, id: TieId) => [tie(b, id).home, tie(b, id).away];

describe('bracket', () => {
  it.each([
    ['the draw', []],
    ['the first result', [{ id: 'm1', round: 1, home: 'p1', away: 'p2' }]],
  ] as [string, Match[]][])('names nobody before %s', (_, matches) => {
    const b = bracket(data({}, matches), rows(), now);
    expect(b).toMatchObject({ provisional: true, pending: 'league', seeds: [] });
    expect(b.ties.every((t) => t.home === undefined && t.away === undefined)).toBe(true);
    expect(tie(b, 'qf1').status).toEqual({ kind: 'waiting', for: 'league' });
  });

  it('seeds the top 8 as 1v8, 4v5, 2v7 and 3v6', () => {
    const b = bracket(data(), rows(), now);
    expect(b.provisional).toBe(false);
    expect(b.seeds).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
    expect(['qf1', 'qf2', 'qf3', 'qf4'].map((id) => sides(b, id as TieId))).toEqual([
      ['p1', 'p8'],
      ['p4', 'p5'],
      ['p2', 'p7'],
      ['p3', 'p6'],
    ]);
    expect(tie(b, 'qf1')).toMatchObject({ game: 'four', start: QF_START, nextFirst: 'home' });
    expect(tie(b, 'qf1').status.kind).toBe('open');
    expect(tie(b, 'sf1').status).toEqual({ kind: 'waiting', for: 'ties' });
    expect(tie(b, 'sf1').home).toBeUndefined();
  });

  it('is provisional before the league ends, with no winners', () => {
    const b = bracket(data({ qf1: { games: [{ result: 'home' }] } }, pending), rows(), now);
    expect(b.provisional).toBe(true);
    expect(sides(b, 'qf1')).toEqual(['p1', 'p8']);
    expect(tie(b, 'qf1').winner).toBeUndefined();
    expect(tie(b, 'qf1').status).toEqual({ kind: 'waiting', for: 'league' });
  });

  it('takes a shared place inside the top 8 once the order is known', () => {
    const b = bracket(data(), rows([4, 5]), now);
    expect(b.provisional).toBe(false);
    expect(sides(b, 'qf2')).toEqual(['p4', 'p5']);
    expect(bracket(data(), rows([9, 10], true), now).provisional).toBe(false);
  });

  it('waits for the dice when nothing else orders players in the top 8', () => {
    const b = bracket(data(), rows([4, 5], true), now);
    expect(b).toMatchObject({ provisional: true, pending: 'dice', dice: [['p4', 'p5']] });
    expect(tie(b, 'qf1').status).toEqual({ kind: 'waiting', for: 'dice' });
    expect(bracket(data({}, pending), rows([4, 5], true), now)).toMatchObject({
      pending: 'league',
      dice: [],
    });
  });

  it('leaves the places at the cut open until the play-off is over', () => {
    const level = rows([8, 9]);
    const playing = bracket(data({ qf1: { games: [{ result: 'home' }] } }), level, now);
    expect(playing).toMatchObject({ provisional: true, pending: 'playoff' });
    expect(playing.seeds).toHaveLength(7);
    expect(sides(playing, 'qf1')).toEqual(['p1', undefined]);
    expect(tie(playing, 'qf1').status).toEqual({ kind: 'waiting', for: 'playoff' });
    const over = bracket(data({}, done, { ties: { po1: { noShow: 'home' } } }), level, now);
    expect(over.provisional).toBe(false);
    expect(sides(over, 'qf1')).toEqual(['p1', 'p9']);
  });

  it('replays draws with the other player moving first until one wins', () => {
    const draws = bracket(
      data({ qf1: { games: [{ result: 'draw' }, { result: 'draw' }] } }),
      rows(),
      now,
    );
    expect(tie(draws, 'qf1')).toMatchObject({ nextFirst: 'home', status: { kind: 'open' } });
    expect(tie(draws, 'qf1').winner).toBeUndefined();

    const b = bracket(
      data({ qf1: { games: [{ result: 'draw' }, { result: 'away' }] } }),
      rows(),
      now,
    );
    expect(tie(b, 'qf1')).toMatchObject({
      winner: 'p8',
      decidedBy: 'game',
      status: { kind: 'played' },
    });
  });

  it('sends a player through after a no-show, or a deadline the organiser confirms', () => {
    const noShow = bracket(data({ qf2: { noShow: 'home' } }), rows(), now);
    expect(tie(noShow, 'qf2')).toMatchObject({ winner: 'p5', decidedBy: 'noShow' });

    const late = Date.parse(QF_START) + 25 * HOUR;
    // Past the deadline alone decides nothing: the result may not be written down yet.
    const games = [{ result: 'draw' }] as const;
    const unconfirmed = bracket(data({ qf3: { games } }), rows(), late);
    expect(tie(unconfirmed, 'qf3').winner).toBeUndefined();
    expect(tie(unconfirmed, 'qf3').status.kind).toBe('overdue');

    const confirmed = data({ qf3: { games, deadlinePassed: true } });
    expect(tie(bracket(confirmed, rows(), late), 'qf3')).toMatchObject({
      winner: 'p2',
      decidedBy: 'deadline',
    });
    expect(tie(bracket(confirmed, rows(), now), 'qf3').winner).toBeUndefined();
  });

  it('uses a moved start time for the deadline', () => {
    const late = Date.parse(QF_START) + 25 * HOUR;
    const b = bracket(data({ qf4: { start: '2027-01-26T20:00:00+01:00' } }), rows(), late);
    expect(tie(b, 'qf4').winner).toBeUndefined();
    expect(tie(b, 'qf4').status.kind).toBe('open');
  });

  it('makes the better-placed player home in the semi-finals and the final', () => {
    const b = bracket(
      data({
        qf1: { games: [{ result: 'away' }] }, // p8
        qf2: { games: [{ result: 'home' }] }, // p4
        qf3: { games: [{ result: 'home' }] }, // p2
        qf4: { games: [{ result: 'away' }] }, // p6
        sf1: { games: [{ result: 'away' }] }, // p4 home, p8 away: p8 wins
        sf2: { games: [{ result: 'home' }] }, // p2
        final: { start: '2027-01-29T20:00:00+01:00' },
      }),
      rows(),
      now,
    );
    expect(sides(b, 'sf1')).toEqual(['p4', 'p8']);
    expect(tie(b, 'sf1')).toMatchObject({
      homeFrom: { winnerOf: 'qf2' },
      awayFrom: { winnerOf: 'qf1' },
    });
    expect(tie(b, 'sf1').winner).toBe('p8');
    expect(sides(b, 'sf2')).toEqual(['p2', 'p6']);
    expect(sides(b, 'final')).toEqual(['p2', 'p8']);
    expect(tie(b, 'final')).toMatchObject({ game: 'fleet', status: { kind: 'upcoming' } });
  });
});
