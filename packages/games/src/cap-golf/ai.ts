// The server chooses a shot by trying some with the real physics; clients only replay the saved
// vector (ADRs 0005 and 0022), so this may use any arithmetic.
import { other, type BotLevel, type Seat } from '../engine';
import { outcome, roundedShot, type State } from './engine';
import { HOLES, type Hole } from './holes';
import {
  HEIGHT,
  MAX_SHOT,
  WIDTH,
  canRest,
  simulate,
  teeFor,
  type Move,
  type Point,
} from './physics';

const radians = Math.PI / 180;

interface Profile {
  /** How many directions it tries, all around, besides straight at the hole. */
  directions: number;
  powers: readonly number[];
  /** How many of those shots it compares, picked at random; all of them without it. */
  sample?: number;
  /** Tries its best shots again with its own error, to choose one that forgives it. */
  rehearse?: { shots: number; times: number };
  /** The most its aim is off, to either side. */
  aimError: number;
  /** The most its strength is off, as a part of it. */
  powerError: number;
}
const powers = [150, 300, 450, 650, 1000];
const profiles: Record<BotLevel, Profile> = {
  easy: { directions: 48, powers, sample: 60, aimError: 10 * radians, powerError: 0.2 },
  normal: { directions: 48, powers, aimError: 8 * radians, powerError: 0.15 },
  hard: {
    directions: 72,
    powers: [150, 300, 450, 600, 800, 1000],
    rehearse: { shots: 12, times: 8 },
    aimError: 6 * radians,
    powerError: 0.12,
  },
};

/** The space between the points of a route map. */
const GRID = 20;
const COLUMNS = WIDTH / GRID + 1,
  ROWS = HEIGHT / GRID + 1;
/** From this near, a cap that can rest has nothing between it and the hole. */
const BESIDE = 70;
/** Farther than any real way to the hole. */
const NO_WAY = 10_000;

/** How far the hole is from each point of the grid, going round walls and water. */
function routeMap(hole: Hole): Float64Array {
  const map = new Float64Array(COLUMNS * ROWS).fill(Infinity);
  const pointOf = (i: number): Point => ({
    x: (i % COLUMNS) * GRID,
    y: Math.floor(i / COLUMNS) * GRID,
  });
  const free = Array.from(map, (_, i) => canRest(pointOf(i), hole));
  let reached: number[] = [];
  free.forEach((isFree, i) => {
    const { x, y } = pointOf(i);
    const distance = Math.hypot(x - hole.cup.x, y - hole.cup.y);
    if (!isFree || distance > BESIDE) return;
    map[i] = distance;
    reached.push(i);
  });
  // Spreads out from the hole until no point gets nearer.
  while (reached.length) {
    const nearer = new Set<number>();
    for (const i of reached)
      for (const dy of [-1, 0, 1])
        for (const dx of [-1, 0, 1]) {
          const column = (i % COLUMNS) + dx,
            to = i + dy * COLUMNS + dx;
          if (column < 0 || column >= COLUMNS || !free[to]) continue;
          const distance = map[i]! + GRID * Math.hypot(dx, dy);
          if (distance >= map[to]! - 1e-6) continue;
          map[to] = distance;
          nearer.add(to);
        }
    reached = [...nearer];
  }
  return map;
}

const maps = new Map<Hole, Float64Array>();
/** Worked out when first needed: the Mini Apps load this file too, and never ask. */
function mapOf(hole: Hole) {
  let map = maps.get(hole);
  if (!map) maps.set(hole, (map = routeMap(hole)));
  return map;
}

/** About how far a cap has to go from `p` to the hole, by the way round. */
export function wayToHole(hole: Hole, p: Point): number {
  const map = mapOf(hole);
  const column = Math.floor(p.x / GRID),
    row = Math.floor(p.y / GRID);
  let best = NO_WAY;
  for (const y of [row, row + 1])
    for (const x of [column, column + 1]) {
      if (x >= COLUMNS || y >= ROWS) continue;
      best = Math.min(best, map[y * COLUMNS + x]! + Math.hypot(p.x - x * GRID, p.y - y * GRID));
    }
  return best;
}

/** A shot before it is rounded, so the error can change it. */
interface Plan {
  direction: number;
  power: number;
}
const toMove = ({ direction, power }: Plan): Move =>
  roundedShot(Math.cos(direction) * power, Math.sin(direction) * power);

/** The shot as the bot manages to play it. */
const played = ({ direction, power }: Plan, profile: Profile, rng: () => number): Move =>
  toMove({
    direction: direction + (rng() * 2 - 1) * profile.aimError,
    power: Math.min(MAX_SHOT, power * (1 + (rng() * 2 - 1) * profile.powerError)),
  });

/** `count` of `items` at random. */
function sample<T>(items: readonly T[], count: number, rng: () => number): T[] {
  const left = [...items];
  return Array.from({ length: count }, () => left.splice(Math.floor(rng() * left.length), 1)[0]!);
}

const nearestFirst = (a: { left: number }, b: { left: number }) => a.left - b.left;

function choose(state: State, profile: Profile, rng: () => number): Plan {
  const { caps, turn } = state;
  const hole = HOLES[state.hole]!;
  const from = caps[turn] ?? teeFor(hole, caps[other(turn)]);
  /** How far from the hole a shot leaves the cap. */
  const leaves = (move: Move) => {
    const { end, drops } = simulate(hole, caps, { seat: turn, ...move });
    if (drops.some((drop) => drop.seat === turn && drop.into === 'hole')) return 0;
    // Off the board without being holed: its first shot went into the water.
    return wayToHole(hole, end[turn] ?? from);
  };
  const directions = [
    Math.atan2(hole.cup.y - from.y, hole.cup.x - from.x),
    ...Array.from(
      { length: profile.directions },
      (_, i) => (i * 360 * radians) / profile.directions,
    ),
  ];
  const all = directions.flatMap((direction) =>
    profile.powers.map((power) => ({ direction, power })),
  );
  const best = (profile.sample ? sample(all, profile.sample, rng) : all)
    .map((plan) => ({ plan, left: leaves(toMove(plan)) }))
    .sort(nearestFirst);
  if (!profile.rehearse) return best[0]!.plan;
  const { shots, times } = profile.rehearse;
  return best
    .slice(0, shots)
    .map(({ plan }) => {
      let left = 0;
      for (let i = 0; i < times; i++) left += leaves(played(plan, profile, rng));
      return { plan, left };
    })
    .sort(nearestFirst)[0]!.plan;
}

/** The bot's shot for `seat`, the one to shoot. `rng` is the server's random source. */
export function chooseMove(state: State, seat: Seat, level: BotLevel, rng = Math.random): Move {
  if (outcome(state) || state.turn !== seat) throw new Error('Not the bot’s turn');
  const profile = profiles[level];
  return played(choose(state, profile, rng), profile, rng);
}
