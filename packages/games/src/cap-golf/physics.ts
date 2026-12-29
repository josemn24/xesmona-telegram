// How a Cap Golf shot plays out on a hole, shared by the server and the replay. The arithmetic
// rule of ADR 0022 applies. Positions are in board units; velocities per fixed step.
import {
  collide,
  distance2,
  settle,
  slow,
  speedOf,
  square,
  substeps,
  type Board,
  type Disc,
  type Point,
} from '../discs';
import type { Seat } from '../engine';
import type { Area, Hole, Wall } from './holes';

export type { Point };

export const WIDTH = 600;
export const HEIGHT = 1000;
export const CAP = 32;
/** Half a wall's thickness. */
export const WALL = 8;
export const HZ = 120;
export const STEP_LIMIT = 10 * HZ;
export const MIN_SHOT = 32;
export const MAX_SHOT = 1000;

export const DEFAULTS = {
  /** The strongest shot's speed. */
  speed: 14,
  friction: 0.007,
  /** Friction while a cap's centre is on sand. */
  sand: 0.04,
  brake: 0.045,
  bounce: 0.6,
  wallBounce: 0.55,
  /** The hole catches a cap whose centre is this near its own… */
  cup: 38,
  /** …and slower than this. */
  catchSpeed: 5,
};
export type Tuning = typeof DEFAULTS;

/** Each seat's cap. Null before its first shot on the hole and once it has finished. */
export type Caps = readonly [Point | null, Point | null];

export interface Move {
  dx: number;
  dy: number;
}
export interface Shot extends Move {
  seat: Seat;
}
export interface Drop {
  seat: Seat;
  into: 'hole' | 'water';
  /** The step in which it happened, from 1. */
  step: number;
}
export interface Simulation {
  /** Null for a holed cap, and for one that is back off the board. */
  end: [Point | null, Point | null];
  steps: number;
  /** The caps that went into the hole or the water, in order. */
  drops: Drop[];
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export const isIn = (p: Point, { left, top, right, bottom }: Area) =>
  p.x >= left && p.x <= right && p.y >= top && p.y <= bottom;

/** The point of a wall's line nearest to `p`. */
function nearestOn({ from, to }: Wall, p: Point): Point {
  const x = to.x - from.x,
    y = to.y - from.y;
  const along = ((p.x - from.x) * x + (p.y - from.y) * y) / (x * x + y * y);
  const t = clamp(along, 0, 1);
  return { x: from.x + x * t, y: from.y + y * t };
}

export const touches = (wall: Wall, p: Point, radius = CAP) =>
  distance2(p, nearestOn(wall, p)) < square(radius + WALL);

/** Whether a cap can lie there: on the board, clear of walls, water and the hole. */
export function canRest(p: Point, hole: Hole, tuning: Tuning = DEFAULTS): boolean {
  return (
    p.x >= CAP &&
    p.x <= WIDTH - CAP &&
    p.y >= CAP &&
    p.y <= HEIGHT - CAP &&
    distance2(p, hole.cup) > square(tuning.cup) &&
    !hole.walls.some((wall) => touches(wall, p)) &&
    !hole.water.some((area) => isIn(p, area))
  );
}

/** How far to each side of the tee a cap starts when the other is in the way. */
export const TEE_GAP = 72;

/** Where a cap plays its first shot: the tee or, if `rival` is in the way, beside it. */
export function teeFor({ tee }: Hole, rival: Point | null): Point {
  // One cap can't be in the way of all three.
  for (const dx of [0, TEE_GAP, -TEE_GAP]) {
    const p = { x: tee.x + dx, y: tee.y };
    if (!rival || distance2(p, rival) >= square(2 * CAP)) return p;
  }
  throw new Error('No room on the tee');
}

export function hitEdges(p: Disc, bounce: number) {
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

export function hitWall(p: Disc, wall: Wall, bounce: number) {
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

const boardOf = (hole: Hole, tuning: Tuning): Board => ({
  place(p) {
    p.x = clamp(Math.round(p.x), CAP, WIDTH - CAP);
    p.y = clamp(Math.round(p.y), CAP, HEIGHT - CAP);
  },
  allows: (p) => canRest(p, hole, tuning),
  reach: HEIGHT,
});

type Pair<T> = [T, T];
const each = <T, U>([a, b]: readonly [T, T], f: (item: T, seat: Seat) => U): Pair<U> => [
  f(a, 0),
  f(b, 1),
];
const read = (discs: Readonly<Pair<Disc | null>>) => each(discs, (p) => p && { x: p.x, y: p.y });
const discAt = ({ x, y }: Point): Disc => ({ x, y, vx: 0, vy: 0, radius: CAP, mass: 1 });

/**
 * Plays a shot on `hole`. If the shooter's cap isn't on the board, it is its first shot, from the
 * tee. A cap that goes into the water ends where it was in `before`: off the board after a first shot.
 */
export function simulate(
  hole: Hole,
  before: Caps,
  shot: Shot,
  tuning: Tuning = DEFAULTS,
  frame?: (caps: [Point | null, Point | null]) => void,
): Simulation {
  const rival = before[shot.seat === 0 ? 1 : 0];
  const discs = each(before, (p, seat) => {
    const from = p ?? (seat === shot.seat ? teeFor(hole, rival) : null);
    return from && discAt(from);
  });
  const moving = discs[shot.seat]!;
  moving.vx = (shot.dx * tuning.speed) / MAX_SHOT;
  moving.vy = (shot.dy * tuning.speed) / MAX_SHOT;
  const drops: Drop[] = [];
  const on = () => discs.filter((p) => p !== null);
  for (let step = 1; step <= STEP_LIMIT; step++) {
    const parts = substeps(on(), CAP / 4);
    for (let part = 0; part < parts && on().length; part++) {
      for (const p of on()) {
        p.x += p.vx / parts;
        p.y += p.vy / parts;
      }
      if (discs[0] && discs[1]) collide(discs[0], discs[1], tuning.bounce);
      for (const seat of [0, 1] as const) {
        const p = discs[seat];
        if (!p) continue;
        hitEdges(p, tuning.wallBounce);
        for (const wall of hole.walls) hitWall(p, wall, tuning.wallBounce);
        const holed =
          distance2(p, hole.cup) <= square(tuning.cup) && speedOf(p) < tuning.catchSpeed;
        if (!holed && !hole.water.some((area) => isIn(p, area))) continue;
        // It takes no further part in the shot.
        discs[seat] = null;
        drops.push({ seat, into: holed ? 'hole' : 'water', step });
      }
    }
    let sliding = false;
    for (const p of on()) {
      const friction = hole.sand.some((area) => isIn(p, area)) ? tuning.sand : tuning.friction;
      if (slow(p, friction, () => tuning.brake)) sliding = true;
    }
    if (!sliding || step === STEP_LIMIT) {
      for (const { seat, into } of drops) {
        const back = before[seat];
        if (into === 'water' && back) discs[seat] = discAt(back);
      }
      // The other cap may have stopped where one comes back, so this comes after.
      settle(on(), boardOf(hole, tuning));
      const end = read(discs);
      frame?.(end);
      return { end, steps: step, drops };
    }
    frame?.(read(discs));
  }
  throw new Error('Unreachable step limit');
}
