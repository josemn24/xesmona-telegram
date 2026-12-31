// Checks the real data file, so a hand edit that breaks it fails `pnpm check` before a deploy,
// and every sample scenario at the moment it describes.
import { describe, expect, it } from 'vitest';
import { bracket } from '../rules/bracket';
import { dateProblems, GAME_LINK, missingGames } from '../rules/checks';
import { standings } from '../rules/standings';
import { startOf, toMillis } from '../rules/time';
import { defineTournament, type TieRecord, type Tournament } from '../rules/types';
import { SAMPLES } from './samples';
import { tournament as real } from './tournament';

const START = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z)$/;

const cases: [string, Tournament, number][] = [
  ['the data file', real, Date.now()],
  ...SAMPLES.map((s): [string, Tournament, number] => [
    `sample ${s.id}`,
    s.tournament,
    toMillis(s.now),
  ]),
];

describe.each(cases)('%s', (_, tournament, now) => {
  const { players, rounds, matches, playoff, knockout, tiebreaks } = tournament;
  const ids = new Set<string>(players.map((p) => p.id));

  it('has unique player ids and names', () => {
    expect(ids.size).toBe(players.length);
    expect(new Set(players.map((p) => p.name)).size).toBe(players.length);
  });

  it('numbers the rounds 1, 2, 3…', () => {
    expect(rounds.map((r) => r.number)).toEqual(rounds.map((_, i) => i + 1));
  });

  it('puts every match in a round, with two known, different players', () => {
    expect(new Set(matches.map((m) => m.id)).size).toBe(matches.length);
    for (const m of matches) {
      expect(
        rounds.some((r) => r.number === m.round),
        m.id,
      ).toBe(true);
      expect(ids.has(m.home) && ids.has(m.away), m.id).toBe(true);
      expect(m.home, m.id).not.toBe(m.away);
    }
  });

  it('has nobody twice in a round and no pair twice', () => {
    for (const round of rounds) {
      const playing = matches
        .filter((m) => m.round === round.number)
        .flatMap((m) => [m.home, m.away]);
      expect(new Set(playing).size, `round ${round.number}`).toBe(playing.length);
    }
    const pairs = matches.map((m) => [m.home, m.away].sort().join('-'));
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it('writes every start time with its offset', () => {
    const starts = [
      ...rounds.map((r) => r.start),
      ...matches.map((m) => m.start),
      ...Object.values(knockout.stages).map((s) => s.start),
      playoff.start,
      ...Object.values(playoff.ties).map((t) => t.start),
      ...Object.values(knockout.ties).map((t) => t.start),
      ...matches.map((m) => m.playedAt),
      tournament.leagueDeadline,
    ].filter((s): s is string => s !== undefined);
    for (const start of starts) {
      expect(start).toMatch(START);
      expect(() => toMillis(start)).not.toThrow();
    }
  });

  it('has no result in the future, nor on a match without a start time', () => {
    for (const m of matches.filter((m) => m.result !== undefined)) {
      const start = startOf(m, rounds);
      expect(start, m.id).toBeDefined();
      expect(toMillis(start!), m.id).toBeLessThanOrEqual(now);
    }
  });

  it('has dates that fit the format', () => {
    expect(dateProblems(tournament, now)).toEqual([]);
  });

  it('announces the game of every round and stage before it starts', () => {
    expect(missingGames(tournament, now)).toEqual([]);
  });

  it('links games with t.me message links', () => {
    const links = [
      ...matches.map((m) => m.link),
      ...[...Object.values(playoff.ties), ...Object.values(knockout.ties)].flatMap((t) =>
        (t.games ?? []).map((g) => g.link),
      ),
    ].filter((l) => l !== undefined);
    for (const link of links) expect(link).toMatch(GAME_LINK);
  });

  it('records the play-off only for ties that have been drawn', () => {
    const drawn = bracket(tournament, standings(tournament), now).playoff.ties.map((t) => t.id);
    expect(drawn).toEqual(expect.arrayContaining(Object.keys(playoff.ties)));
  });

  it('ends each tie at its first decisive game', () => {
    for (const [id, tie] of [...Object.entries(playoff.ties), ...Object.entries(knockout.ties)] as [
      string,
      TieRecord,
    ][]) {
      const games = tie.games ?? [];
      const decisive = games.findIndex((g) => g.result !== 'draw');
      if (decisive !== -1) expect(games.length, id).toBe(decisive + 1);
      if (tie.noShow) expect(decisive, `${id}: a no-show and a winner`).toBe(-1);
      if (tie.deadlinePassed) {
        expect(decisive === -1 && !tie.noShow, `${id}: closed by deadline and decided`).toBe(true);
      }
    }
  });

  it('names known players, once each, in the order of the dice', () => {
    for (const list of tiebreaks) {
      expect(list.every((id) => ids.has(id))).toBe(true);
      expect(new Set(list).size).toBe(list.length);
    }
  });
});

describe('the data file types', () => {
  it('rejects unknown player ids and non-competitive games at compile time', () => {
    const stages = {
      quarter: { game: 'four' },
      semi: { game: 'four' },
      final: { game: 'caps' },
    } as const;
    defineTournament({
      name: 'x',
      timeZone: 'Europe/Madrid',
      windowHours: 24,
      players: [{ id: 'ada', name: 'Ada' }],
      // @ts-expect-error: tic-tac-toe has no competitive mode
      rounds: [{ number: 1, game: 'three' }],
      // @ts-expect-error: 'zed' isn't a player
      matches: [{ id: 'm', round: 1, home: 'ada', away: 'zed' }],
      playoff: { ties: {} },
      knockout: { stages, ties: {} },
      tiebreaks: [],
    });
    expect(true).toBe(true);
  });
});
