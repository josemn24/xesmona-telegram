// Each scenario shows what its description promises, so the samples stay useful as the rules
// change.
import { describe, expect, it } from 'vitest';
import { toMillis } from '../../rules/time';
import { buildView } from '../../site/view';
import { SAMPLES } from '.';

const view = (id: string) => {
  const sample = SAMPLES.find((s) => s.id === id)!;
  return buildView(sample.tournament, toMillis(sample.now));
};
const statuses = (v: ReturnType<typeof view>) =>
  new Set(v.rounds.flatMap((r) => r.matches.map((m) => m.status.kind)));

describe('samples', () => {
  it('have unique ids', () => {
    expect(new Set(SAMPLES.map((s) => s.id)).size).toBe(SAMPLES.length);
  });

  it('before-start: no results, round 1 upcoming, some rounds without a date or a game', () => {
    const v = view('before-start');
    expect(v.latest).toEqual([]);
    expect(v.currentRound).toBe(1);
    expect(statuses(v)).toEqual(new Set(['upcoming', 'unscheduled']));
    expect(v.rounds.some((r) => r.round.game === undefined)).toBe(true);
    expect(v.bracket.provisional).toBe(true);
  });

  it('mid-league: played, open, late, upcoming and unscheduled matches at once', () => {
    const v = view('mid-league');
    expect(statuses(v)).toEqual(new Set(['played', 'open', 'late', 'upcoming', 'unscheduled']));
    expect(v.pending.map((m) => m.match.id)).toEqual(['r2m8']);
    expect(v.rounds.some((r) => r.matches.some((m) => m.moved))).toBe(true);
    expect(v.table.some((row) => row.shared)).toBe(true);
    expect(v.bracket.provisional).toBe(true);
  });

  it('playoff: a tie won and one to be replayed, with the last two places open', () => {
    const v = view('playoff');
    expect(v.bracket.pending).toBe('playoff');
    expect(v.bracket.seeds).toHaveLength(6);
    const { ties, places } = v.bracket.playoff;
    expect(places).toBe(2);
    expect(ties.map((t) => [t.home, t.away, t.winner])).toEqual([
      ['kira', 'leo', 'kira'],
      ['pablo', 'hugo', undefined],
    ]);
    expect(ties[1]).toMatchObject({ nextFirst: 'away', status: { kind: 'open' } });
  });

  it('league-done: a settled bracket with quarter-finals in every state', () => {
    const v = view('league-done');
    expect(statuses(v)).toEqual(new Set(['played']));
    expect(v.bracket.provisional).toBe(false);
    // Three players level on points at the cut, for two places.
    const [seventh, eighth, ninth] = v.table.slice(6, 9);
    expect(seventh!.points).toBe(eighth!.points);
    expect(eighth!.points).toBe(ninth!.points);
    expect(v.bracket.playoff).toMatchObject({
      state: 'done',
      through: ['ada', 'kira'],
      out: ['hugo'],
    });
    const qf = v.bracket.ties.filter((t) => t.stage === 'quarter');
    expect(qf.map((t) => t.decidedBy)).toEqual([undefined, 'noShow', 'game', undefined]);
    expect(qf[0]).toMatchObject({ nextFirst: 'away', status: { kind: 'open' } });
    expect(v.bracket.ties.find((t) => t.id === 'final')?.game).toBeUndefined();
  });

  it('finished: every tie decided and a champion', () => {
    const v = view('finished');
    expect(v.bracket.ties.every((t) => t.winner !== undefined)).toBe(true);
    expect(v.bracket.ties.find((t) => t.id === 'final')?.winner).toBe('ada');
    expect(v.bracket.ties.find((t) => t.id === 'sf2')?.games).toHaveLength(2);
  });
});
