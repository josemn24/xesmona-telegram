import { describe, expect, it } from 'vitest';
import { roundRobin, shuffle } from './schedule';

const players = Array.from({ length: 16 }, (_, i) => `p${i + 1}`);
const pair = (a: string, b: string) => [a, b].sort().join('-');

describe('roundRobin', () => {
  const schedule = roundRobin(players, 7);

  it('gives 7 rounds of 8 matches, nobody twice in a round', () => {
    expect(schedule).toHaveLength(7);
    for (const [i, round] of schedule.entries()) {
      expect(round).toHaveLength(8);
      expect(round.every((m) => m.round === i + 1)).toBe(true);
      expect(new Set(round.flatMap((m) => [m.home, m.away])).size).toBe(16);
    }
  });

  it('never pairs the same players twice', () => {
    const pairs = schedule.flat().map((m) => pair(m.home, m.away));
    expect(new Set(pairs).size).toBe(56);
  });

  it('has every player home 3 or 4 times over 7 rounds', () => {
    for (const p of players) {
      const home = schedule.flat().filter((m) => m.home === p).length;
      expect([3, 4]).toContain(home);
    }
  });

  it('keeps home games balanced after any number of rounds', () => {
    const full = roundRobin(players, 15);
    for (let k = 1; k <= 15; k++) {
      for (const p of players) {
        const home = full
          .slice(0, k)
          .flat()
          .filter((m) => m.home === p).length;
        expect(home).toBeGreaterThanOrEqual(Math.floor(k / 2));
        expect(home).toBeLessThanOrEqual(Math.ceil(k / 2));
      }
    }
  });

  it.each([12, 14, 16, 18])('gives %i players 6 rounds, 3 of them at home', (n) => {
    const some = Array.from({ length: n }, (_, i) => `p${i + 1}`);
    const matches = roundRobin(some, 6).flat();
    expect(matches).toHaveLength((n / 2) * 6);
    expect(new Set(matches.map((m) => pair(m.home, m.away))).size).toBe(matches.length);
    for (const p of some) expect(matches.filter((m) => m.home === p)).toHaveLength(3);
  });

  it('leaves rounds 1 to 7 unchanged when 9 are asked for', () => {
    expect(roundRobin(players, 9).slice(0, 7)).toEqual(schedule);
  });

  it('makes every pair meet once over the full round-robin', () => {
    const pairs = roundRobin(players, 15)
      .flat()
      .map((m) => pair(m.home, m.away));
    expect(new Set(pairs).size).toBe((16 * 15) / 2);
  });

  it('rejects an odd number of players and too many rounds', () => {
    expect(() => roundRobin(players.slice(0, 15), 7)).toThrow(/even/);
    expect(() => roundRobin(players, 16)).toThrow(/1 to 15/);
    expect(() => roundRobin(players, 0)).toThrow();
  });
});

describe('shuffle', () => {
  it('repeats the same draw for the same seed', () => {
    expect(shuffle(players, 42)).toEqual(shuffle(players, 42));
    expect(shuffle(players, 42)).not.toEqual(shuffle(players, 43));
  });

  it('keeps every player once', () => {
    expect([...shuffle(players, 7)].sort()).toEqual([...players].sort());
  });
});
