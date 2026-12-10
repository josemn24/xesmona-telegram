// The league schedule (ADR 0021): the first rounds of a round-robin made with the circle method,
// from players shuffled with a seed, so the draw can be repeated.

export interface Pairing<P extends string = string> {
  round: number;
  home: P;
  away: P;
}

/**
 * The first `rounds` rounds of a round-robin, by the circle method: the first player stays put
 * and the others turn one place each round. Every pair meets at most once and nobody plays twice
 * in a round. Home and away alternate so that, after any number of rounds k, every player has
 * been home ⌊k/2⌋ or ⌈k/2⌉ times. Round r doesn't depend on how many rounds are asked for, so
 * adding rounds never changes the ones before.
 */
export function roundRobin<P extends string>(
  players: readonly P[],
  rounds: number,
): Pairing<P>[][] {
  const n = players.length;
  if (n < 2 || n % 2 !== 0)
    throw new Error(`a round-robin needs an even number of players, got ${n}`);
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > n - 1) {
    throw new Error(`${n} players allow 1 to ${n - 1} rounds, got ${rounds}`);
  }
  let circle = [...players];
  const schedule: Pairing<P>[][] = [];
  for (let r = 0; r < rounds; r++) {
    const pairings: Pairing<P>[] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = circle[i]!;
      const b = circle[n - 1 - i]!;
      // The fixed player alternates by round; every other pair by its place in the circle.
      const aHome = i === 0 ? r % 2 === 0 : i % 2 === 1;
      pairings.push(
        aHome ? { round: r + 1, home: a, away: b } : { round: r + 1, home: b, away: a },
      );
    }
    schedule.push(pairings);
    circle = [circle[0]!, circle[n - 1]!, ...circle.slice(1, n - 1)];
  }
  return schedule;
}

/** A small seeded generator (mulberry32): the same seed gives the same draw. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates with a seed: the draw's order of players. */
export function shuffle<T>(items: readonly T[], seed: number): T[] {
  const random = seededRandom(seed);
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
