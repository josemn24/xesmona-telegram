// How a Cap Golf shot plays out: two caps and two balls on a hole, shared by the server and the
// replay. The arithmetic rule of ADR 0022 applies. Positions are in board units; velocities per
// fixed step.
import {
  collide,
  distance2,
  settle,
  slow,
  speedOf,
  square,
  substeps,
  type Disc,
  type Point,
} from '../discs';
import type { Seat } from '../engine';
import { HEIGHT, WIDTH, shapeOf, type Area, type Hole, type Wall } from './holes';

export type { Point };

export const CAP = 32;
export const BALL = 18;
/** Half a wall's thickness. */
export const WALL = 8;
export const HZ = 120;
export const STEP_LIMIT = 10 * HZ;
export const MIN_SHOT = 32;
export const MAX_SHOT = 1000;

export const DEFAULTS = {
  /** The strongest shot's speed. */
  speed: 10,
  friction: 0.007,
  brake: 0.045,
  ballFriction: 0.007,
  ballBrake: 0.03,
  /** Against a cap's 1. */
  ballMass: 0.6,
  /** Friction on sand, for caps and balls. */
  sand: 0.04,
  /** Between caps and balls, and between balls. */
  ballBounce: 0.8,
  capBounce: 0.6,
  /** Off the edges of the board and the walls. */
  edgeBounce: 0.55,
  /** The hole catches a ball whose centre is this near its own… */
  cup: 38,
  /** …and slower than this. */
  catchSpeed: 6,
};
export type Tuning = typeof DEFAULTS;

/** What is on the board: each seat's cap, then each seat's ball. A holed ball is null. */
export type Pieces = readonly [Point, Point, Point | null, Point | null];
export const ballOf = (seat: Seat) => (seat + 2) as 2 | 3;
const isBall = (index: number) => index >= 2;

export interface Move {
  dx: number;
  dy: number;
}
export interface Shot extends Move {
  seat: Seat;
}
export interface Drop {
  /** Its place in `Pieces`. */
  piece: number;
  into: 'hole' | 'water';
  /** The step in which it happened, from 1. */
  step: number;
}
export interface Simulation {
  end: Pieces;
  steps: number;
  /** What went into the hole or the water, in order. */
  drops: Drop[];
  /** The pieces that something touched, by their place in `Pieces`. */
  touched: boolean[];
}
export type Frame = readonly (Point | null)[];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Whether a point is on sand or water, whose corners are round. */
export function isIn(p: Point, area: Area) {
  const { left, top, right, bottom, radius } = shapeOf(area);
  const x = clamp(p.x, left + radius, right - radius),
    y = clamp(p.y, top + radius, bottom - radius);
  return distance2(p, { x, y }) <= square(radius);
}

/** The point of a wall's line nearest to `p`. */
function nearestOn({ from, to }: Wall, p: Point): Point {
  const x = to.x - from.x,
    y = to.y - from.y;
  const along = ((p.x - from.x) * x + (p.y - from.y) * y) / (x * x + y * y);
  const t = clamp(along, 0, 1);
  return { x: from.x + x * t, y: from.y + y * t };
}

/** Whether a piece can lie there: on the board, clear of walls and water, and not over the hole. */
export function canRest(hole: Hole, p: Point, radius: number, tuning: Tuning = DEFAULTS) {
  return (
    p.x >= radius &&
    p.x <= WIDTH - radius &&
    p.y >= radius &&
    p.y <= HEIGHT - radius &&
    distance2(p, hole.cup) > square(tuning.cup) &&
    !hole.walls.some((wall) => distance2(p, nearestOn(wall, p)) < square(radius + WALL)) &&
    !hole.water.some((area) => isIn(p, area))
  );
}

function hitEdges(p: Disc, bounce: number) {
  const { radius } = p;
  if (p.x < radius) {
    p.x = radius;
    p.vx = Math.abs(p.vx) * bounce;
  }
  if (p.x > WIDTH - radius) {
    p.x = WIDTH - radius;
    p.vx = -Math.abs(p.vx) * bounce;
  }
  if (p.y < radius) {
    p.y = radius;
    p.vy = Math.abs(p.vy) * bounce;
  }
  if (p.y > HEIGHT - radius) {
    p.y = HEIGHT - radius;
    p.vy = -Math.abs(p.vy) * bounce;
  }
}

function hitWall(p: Disc, wall: Wall, bounce: number) {
  const q = nearestOn(wall, p);
  const gap = p.radius + WALL;
  const d2 = distance2(p, q);
  if (d2 >= gap * gap) return;
  let x = p.x - q.x,
    y = p.y - q.y,
    d = Math.sqrt(d2);
  if (!d) {
    // Its centre is exactly on the line: any side will do, but always the same one.
    x = wall.from.y - wall.to.y;
    y = wall.to.x - wall.from.x;
    d = Math.sqrt(x * x + y * y);
  }
  const nx = x / d,
    ny = y / d;
  p.x = q.x + nx * gap;
  p.y = q.y + ny * gap;
  const speed = p.vx * nx + p.vy * ny;
  if (speed < 0) {
    p.vx -= (1 + bounce) * speed * nx;
    p.vy -= (1 + bounce) * speed * ny;
  }
}

/**
 * Plays a shot. A ball that reaches the hole slowly enough is out. A cap that would stay over the
 * hole, and anything in the water, ends where it was before the shot.
 */
export function simulate(
  hole: Hole,
  before: Pieces,
  shot: Shot,
  tuning: Tuning = DEFAULTS,
  frame?: (pieces: Frame) => void,
): Simulation {
  const discAt = ({ x, y }: Point, i: number): Disc => ({
    x,
    y,
    vx: 0,
    vy: 0,
    radius: isBall(i) ? BALL : CAP,
    mass: isBall(i) ? tuning.ballMass : 1,
  });
  const discs = before.map((p, i) => p && discAt(p, i));
  const shooter = discs[shot.seat]!;
  shooter.vx = (shot.dx * tuning.speed) / MAX_SHOT;
  shooter.vy = (shot.dy * tuning.speed) / MAX_SHOT;
  const drops: Drop[] = [];
  const touched = discs.map(() => false);
  const on = () => discs.filter((p) => p !== null);
  const read = () => discs.map((p) => p && { x: p.x, y: p.y });
  for (let step = 1; step <= STEP_LIMIT; step++) {
    const parts = substeps(on(), BALL / 2);
    for (let part = 0; part < parts; part++) {
      for (const p of on()) {
        p.x += p.vx / parts;
        p.y += p.vy / parts;
      }
      for (let i = 0; i < discs.length; i++)
        for (let j = i + 1; j < discs.length; j++) {
          const a = discs[i],
            b = discs[j];
          if (!a || !b) continue;
          if (collide(a, b, isBall(j) ? tuning.ballBounce : tuning.capBounce))
            touched[i] = touched[j] = true;
        }
      for (let i = 0; i < discs.length; i++) {
        const p = discs[i];
        if (!p) continue;
        hitEdges(p, tuning.edgeBounce);
        for (const wall of hole.walls) hitWall(p, wall, tuning.edgeBounce);
        const over = distance2(p, hole.cup) <= square(tuning.cup);
        const holed = isBall(i) && over && speedOf(p) < tuning.catchSpeed;
        if (!holed && !hole.water.some((area) => isIn(p, area))) continue;
        discs[i] = null;
        drops.push({ piece: i, into: holed ? 'hole' : 'water', step });
      }
    }
    let sliding = false;
    discs.forEach((p, i) => {
      if (!p) return;
      const grass = isBall(i) ? tuning.ballFriction : tuning.friction;
      const friction = hole.sand.some((area) => isIn(p, area)) ? tuning.sand : grass;
      if (slow(p, friction, () => (isBall(i) ? tuning.ballBrake : tuning.brake))) sliding = true;
    });
    if (sliding && step < STEP_LIMIT) {
      frame?.(read());
      continue;
    }
    for (const { piece, into } of drops)
      if (into === 'water') discs[piece] = discAt(before[piece]!, piece);
    // A cap can't cover the hole: it goes back.
    for (const seat of [0, 1] as const)
      if (distance2(discs[seat]!, hole.cup) <= square(tuning.cup))
        discs[seat] = discAt(before[seat], seat);
    settle(on(), {
      place(p, radius) {
        p.x = clamp(Math.round(p.x), radius, WIDTH - radius);
        p.y = clamp(Math.round(p.y), radius, HEIGHT - radius);
      },
      allows: (p, radius) => canRest(hole, p, radius, tuning),
      reach: HEIGHT,
    });
    const end = read();
    frame?.(end);
    return { end: end as unknown as Pieces, steps: step, drops, touched };
  }
  throw new Error('Unreachable step limit');
}
