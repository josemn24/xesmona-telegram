// The server chooses a shot by trying some with the real rules; clients only replay the saved
// vector (ADRs 0005 and 0022), so this may use any arithmetic.
import type { BotLevel, Seat } from '../engine';
import { applyMove, holeOf, outcome, roundedShot, type State } from './engine';
import { HEIGHT, WIDTH, type Hole } from './holes';
import {
  BALL,
  CAP,
  DEFAULTS,
  MAX_SHOT,
  ballOf,
  canRest,
  type Move,
  type Pieces,
  type Point,
} from './physics';

const radians = Math.PI / 180;

interface Profile {
  /** How many of the shots it compares, picked at random; all of them without it. */
  sample?: number;
  /** Tries its best shots again with its own error, to choose one that forgives it. */
  rehearse?: { shots: number; times: number };
  /** The most its aim is off, to either side. */
  aimError: number;
  /** The most its strength is off, as a part of it. */
  powerError: number;
}
const profiles: Record<BotLevel, Profile> = {
  easy: { sample: 40, aimError: 12 * radians, powerError: 0.25 },
  normal: { aimError: 7 * radians, powerError: 0.15 },
  hard: { rehearse: { shots: 10, times: 6 }, aimError: 5 * radians, powerError: 0.1 },
};
const POWERS = [150, 300, 450, 650, 1000];
/** Directions it tries all around, and others from one side of its ball to the other. */
const AROUND = 48,
  AT_BALL = 13;

const between = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// --- The way to the hole ----------------------------------------------------------------

/** The space between the points of a route map. */
const GRID = 20;
const COLUMNS = WIDTH / GRID + 1,
  ROWS = HEIGHT / GRID + 1;
/** Farther than any real way to the hole. */
const NO_WAY = 10_000;

interface Way {
  /** About how far a ball has to go to the hole, round walls and water. */
  distance: number;
  /** Where to send it first: the farthest point of the way in a straight line from it. */
  aim: Point;
}

/** Whether a ball can be there, on its way or in the hole. */
const isOpen = (hole: Hole, p: Point) =>
  between(p, hole.cup) <= DEFAULTS.cup || canRest(hole, p, BALL);

/** Whether a ball can go straight from one point to the other. */
function isClear(hole: Hole, from: Point, to: Point) {
  const parts = Math.ceil(between(from, to) / 10);
  for (let i = 1; i <= parts; i++) {
    const x = from.x + ((to.x - from.x) * i) / parts,
      y = from.y + ((to.y - from.y) * i) / parts;
    if (!isOpen(hole, { x, y })) return false;
  }
  return true;
}

/** The way to the hole from each point of the grid where a ball can be. */
function routeMap(hole: Hole): (Way | null)[] {
  const points = Array.from({ length: COLUMNS * ROWS }, (_, i) => ({
    x: (i % COLUMNS) * GRID,
    y: Math.floor(i / COLUMNS) * GRID,
  }));
  const open = points.map((p) => isOpen(hole, p));
  const distances = points.map((p) =>
    between(p, hole.cup) <= DEFAULTS.cup ? between(p, hole.cup) : Infinity,
  );
  /** The next point of the way, by its place in the grid. */
  const next = points.map(() => -1);
  let reached = points.flatMap((_, i) => (distances[i]! < Infinity ? [i] : []));
  // Spreads out from the hole until no point gets nearer.
  while (reached.length) {
    const nearer = new Set<number>();
    for (const i of reached)
      for (const dy of [-1, 0, 1])
        for (const dx of [-1, 0, 1]) {
          const column = (i % COLUMNS) + dx,
            to = i + dy * COLUMNS + dx;
          if (column < 0 || column >= COLUMNS || !open[to]) continue;
          const distance = distances[i]! + GRID * Math.hypot(dx, dy);
          if (distance >= distances[to]! - 1e-6) continue;
          distances[to] = distance;
          next[to] = i;
          nearer.add(to);
        }
    reached = [...nearer];
  }
  return points.map((p, i) => {
    if (distances[i] === Infinity) return null;
    let aim = p;
    for (let to = next[i]!; to >= 0 && isClear(hole, p, points[to]!); to = next[to]!)
      aim = points[to]!;
    return { distance: distances[i]!, aim };
  });
}

const maps = new Map<Hole, (Way | null)[]>();
/** Worked out when first needed: the Mini Apps load this file too, and never ask. */
function mapOf(hole: Hole) {
  let map = maps.get(hole);
  if (!map) maps.set(hole, (map = routeMap(hole)));
  return map;
}

/** The way to the hole for a ball at `p`. */
export function wayToHole(hole: Hole, p: Point): Way {
  if (isClear(hole, p, hole.cup)) return { distance: between(p, hole.cup), aim: hole.cup };
  const map = mapOf(hole);
  const column = Math.floor(p.x / GRID),
    row = Math.floor(p.y / GRID);
  let best: Way = { distance: NO_WAY, aim: hole.cup };
  for (const y of [row, row + 1])
    for (const x of [column, column + 1]) {
      const way = x < COLUMNS && y < ROWS ? map[y * COLUMNS + x] : null;
      if (!way) continue;
      const distance = way.distance + between(p, { x: x * GRID, y: y * GRID });
      if (distance < best.distance) best = { distance, aim: way.aim };
    }
  return best;
}

// --- How good a board is ----------------------------------------------------------------

/** The end of the match counts more than any board. */
const END = 100_000;
/** For its ball in the hole, while the other has a shot left. */
const HOLED = 400;
/** Against the way its ball has left, the distance from its cap to it. */
const REACH = 0.2;
/** For a cap beside its ball. In front of it, twice as much. */
const BESIDE = 120;

/** How far a seat is from holing its ball, counting where its cap lies for the next shot. */
function toGo(hole: Hole, pieces: Pieces, seat: Seat): number {
  const ball = pieces[ballOf(seat)],
    cap = pieces[seat];
  if (!ball) return -HOLED;
  const { distance, aim } = wayToHole(hole, ball);
  const reach = between(cap, ball),
    ahead = between(ball, aim) || 1;
  /** 1 with the cap right behind the ball, and −1 right in front. */
  const behind =
    ((ball.x - cap.x) * (aim.x - ball.x) + (ball.y - cap.y) * (aim.y - ball.y)) / (reach * ahead);
  return distance + REACH * reach + BESIDE * (1 - behind);
}

/** What a shot leaves for whoever shoots: the lower, the better. */
function costOf(state: State, move: Move): number {
  const seat = state.turn;
  const result = applyMove(state, seat, move);
  if (!result.ok) throw new Error(result.reason);
  const end = outcome(result.state);
  // Better than any board, but not than its ball in alone, with the other still to answer.
  if (end === 'draw') return 0;
  if (end?.winner === seat) return -END;
  // A lost match too: of the shots that lose, the one that came nearest.
  return toGo(holeOf(state), result.state.pieces, seat) + (end ? END : 0);
}

// --- The shot ---------------------------------------------------------------------------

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

function plans({ pieces, turn }: State): Plan[] {
  const cap = pieces[turn];
  // Its ball is on the board: once it is in, only the other has a shot left.
  const ball = pieces[ballOf(turn)]!;
  const atBall = Math.atan2(ball.y - cap.y, ball.x - cap.x);
  /** Farther to a side than this, the cap misses the ball. */
  const widest = Math.asin(Math.min(1, (CAP + BALL) / between(cap, ball)));
  const middle = (AT_BALL - 1) / 2;
  const directions = [
    ...Array.from({ length: AT_BALL }, (_, i) => atBall + (widest * (i - middle)) / middle),
    ...Array.from({ length: AROUND }, (_, i) => (i * 360 * radians) / AROUND),
  ];
  return directions.flatMap((direction) => POWERS.map((power) => ({ direction, power })));
}

/** `count` of `items` at random. */
function sample<T>(items: readonly T[], count: number, rng: () => number): T[] {
  const left = [...items];
  return Array.from({ length: count }, () => left.splice(Math.floor(rng() * left.length), 1)[0]!);
}

const cheapest = (options: readonly { plan: Plan; cost: number }[]) =>
  options.reduce((a, b) => (b.cost < a.cost ? b : a)).plan;

function choose(state: State, profile: Profile, rng: () => number): Plan {
  const all = plans(state);
  const options = (profile.sample ? sample(all, profile.sample, rng) : all).map((plan) => ({
    plan,
    cost: costOf(state, toMove(plan)),
  }));
  if (!profile.rehearse) return cheapest(options);
  const { shots, times } = profile.rehearse;
  const best = options.sort((a, b) => a.cost - b.cost).slice(0, shots);
  return cheapest(
    best.map(({ plan }) => {
      let cost = 0;
      for (let i = 0; i < times; i++) cost += costOf(state, played(plan, profile, rng));
      return { plan, cost };
    }),
  );
}

/** The bot's shot for `seat`, the one to shoot. `rng` is the server's random source. */
export function chooseMove(state: State, seat: Seat, level: BotLevel, rng = Math.random): Move {
  if (outcome(state) || state.turn !== seat) throw new Error('Not the bot’s turn');
  const profile = profiles[level];
  return played(choose(state, profile, rng), profile, rng);
}
