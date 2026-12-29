// Cap Sumo's platform and how a shot plays out on it, shared by the server and the replay. The
// arithmetic rule of ADR 0022 applies. Positions are in board units; velocities per fixed step.
import {
  collide,
  distance2,
  settle,
  slow,
  square,
  substeps,
  type Board,
  type Disc,
  type Point,
} from '../discs';
import type { Seat } from '../engine';

export type { Point };

/** The board's width and height: the platform fills it at the start. */
export const SIZE = 600;
export const CENTRE: Readonly<Point> = { x: SIZE / 2, y: SIZE / 2 };
export const START_RADIUS = SIZE / 2;
export const CAP = 32;
export const TEAM = 4;
export const HZ = 120;
export const STEP_LIMIT = 10 * HZ;
export const MIN_SHOT = 32;
export const MAX_SHOT = 1000;

export const DEFAULTS = {
  /** The strongest shot's speed. */
  speed: 7,
  friction: 0.007,
  brake: 0.045,
  bounce: 0.6,
  /** The platform loses `shrinkBy` of its radius after every `shrinkEvery` shots. */
  shrinkEvery: 6,
  shrinkBy: 40,
  minRadius: 100,
};
export type Tuning = typeof DEFAULTS;

/** Seat 0's caps are 0–3 and seat 1's 4–7. A cap that is out is null, and the rest keep theirs. */
export type Caps = readonly (Point | null)[];

export interface Move {
  cap: number;
  dx: number;
  dy: number;
}
export interface Shot extends Move {
  seat: Seat;
}
export interface Simulation {
  end: (Point | null)[];
  steps: number;
  /** The caps that fell, in order, and the step each one did. */
  falls: { index: number; step: number }[];
}

/** The platform's radius once `shots` have been played. */
export function radiusAt(shots: number, tuning: Tuning = DEFAULTS): number {
  const shrinks = Math.floor(shots / tuning.shrinkEvery);
  return Math.max(tuning.minRadius, START_RADIUS - shrinks * tuning.shrinkBy);
}

/** A cap is on the platform while its centre is, the edge included. */
export const isOn = (p: Point, radius: number) => distance2(p, CENTRE) <= square(radius);

/** How seat 1 sees the board: turned 180°. */
export const mirror = ({ x, y }: Point): Point => ({ x: SIZE - x, y: SIZE - y });

const platform = (radius: number): Board => ({
  place(p) {
    p.x = Math.round(p.x);
    p.y = Math.round(p.y);
  },
  allows: (p) => isOn(p, radius),
  reach: 2 * START_RADIUS,
});

const read = (discs: readonly (Disc | null)[]) => discs.map((p) => p && { x: p.x, y: p.y });

/** A cap's straight path in one part of a step. Times on it go from 0 to 1. */
interface Path extends Point {
  dx: number;
  dy: number;
  /** When the cap crosses the edge, or Infinity if it ends on the platform. */
  leaves: number;
}

/** The path of a cap that has just moved. */
function pathOf(p: Disc, parts: number, radius: number): Path {
  const dx = p.vx / parts,
    dy = p.vy / parts;
  const path = { x: p.x - dx, y: p.y - dy, dx, dy, leaves: Infinity };
  if (isOn(p, radius)) return path;
  const x = path.x - CENTRE.x,
    y = path.y - CENTRE.y;
  const a = square(dx) + square(dy),
    b = x * dx + y * dy,
    c = square(x) + square(y) - square(radius);
  return { ...path, leaves: c >= 0 ? 0 : (Math.sqrt(b * b - a * c) - b) / a };
}

/** Whether one of two caps leaves the platform before they touch. */
function leftFirst(p: Path, q: Path): boolean {
  const leaves = Math.min(p.leaves, q.leaves);
  if (leaves === Infinity) return false;
  const x = q.x - p.x,
    y = q.y - p.y,
    dx = q.dx - p.dx,
    dy = q.dy - p.dy;
  const a = square(dx) + square(dy),
    b = x * dx + y * dy,
    c = square(x) + square(y) - square(2 * CAP);
  if (c <= 0) return false;
  const root = b * b - a * c;
  // Paths that never meet: only another cap's push can bring these two together, after this one left.
  return b >= 0 || root < 0 || leaves < (-b - Math.sqrt(root)) / a;
}

/** Plays a shot on a platform of `radius`. The platform shrinks after it, not here. */
export function simulate(
  before: Caps,
  shot: Shot,
  radius: number,
  tuning: Tuning = DEFAULTS,
  frame?: (caps: (Point | null)[]) => void,
  /** Told how each cap was moving, per step, as it fell. In the order of `falls`. */
  fell?: (velocity: Point) => void,
): Simulation {
  const discs: (Disc | null)[] = before.map(
    (p) => p && { x: p.x, y: p.y, vx: 0, vy: 0, radius: CAP, mass: 1 },
  );
  const moving = discs[shot.seat * TEAM + shot.cap];
  if (!moving) throw new Error('The cap shot is out');
  moving.vx = (shot.dx * tuning.speed) / MAX_SHOT;
  moving.vy = (shot.dy * tuning.speed) / MAX_SHOT;
  const falls: Simulation['falls'] = [];
  const on = () => discs.filter((p) => p !== null);
  for (let step = 1; step <= STEP_LIMIT; step++) {
    const parts = substeps(on(), CAP / 4);
    for (let part = 0; part < parts; part++) {
      let leaving = false;
      for (const p of discs) {
        if (!p) continue;
        p.x += p.vx / parts;
        p.y += p.vy / parts;
        if (!isOn(p, radius)) leaving = true;
      }
      // Only needed when a cap leaves in this part, which is rare.
      const paths = leaving ? discs.map((p) => p && pathOf(p, parts, radius)) : null;
      for (let i = 0; i < discs.length; i++) {
        for (let j = i + 1; j < discs.length; j++) {
          const a = discs[i],
            b = discs[j];
          if (!a || !b) continue;
          // A cap that leaves before they touch is already falling: it hits nothing.
          if (paths && leftFirst(paths[i]!, paths[j]!)) continue;
          collide(a, b, tuning.bounce);
        }
      }
      // Out at once: it hits nothing from here on and can't come back.
      for (let i = 0; i < discs.length; i++) {
        const p = discs[i];
        if (!p || isOn(p, radius)) continue;
        discs[i] = null;
        falls.push({ index: i, step });
        fell?.({ x: p.vx, y: p.vy });
      }
      if (!on().length) break;
    }
    let sliding = false;
    for (const p of discs) if (p && slow(p, tuning.friction, () => tuning.brake)) sliding = true;
    if (!sliding || step === STEP_LIMIT) {
      // Only the caps still on, with the edge as a limit: rounding never drops one.
      settle(on(), platform(radius));
      const end = read(discs);
      frame?.(end);
      return { end, steps: step, falls };
    }
    frame?.(read(discs));
  }
  throw new Error('Unreachable step limit');
}
