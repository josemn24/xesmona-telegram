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

  it('league-done: a settled bracket with quarter-finals in every state', () => {
    const v = view('league-done');
    expect(statuses(v)).toEqual(new Set(['played']));
    expect(v.bracket.provisional).toBe(false);
    // Three players level on points at the cut, separated by the opponents' points.
    const [seventh, eighth, ninth] = v.table.slice(6, 9);
    expect(seventh!.points).toBe(eighth!.points);
    expect(eighth!.points).toBe(ninth!.points);
    expect(v.table.slice(0, 9).some((row) => row.shared)).toBe(false);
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
