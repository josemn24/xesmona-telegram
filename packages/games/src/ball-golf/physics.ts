// How a shot plays out in golf with a ball (docs/plans/cap-golf-ball.md): two caps and two balls on
// one hole. A prototype, only for the Lab. The arithmetic rule of ADR 0022 applies.
import type { Hole } from '../cap-golf/holes';
import {
  CAP,
  HEIGHT,
  MAX_SHOT,
  STEP_LIMIT,
  WIDTH,
  hitEdges,
  hitWall,
  isIn,
  touches,
  type Move,
  type Point,
} from '../cap-golf/physics';
import { collide, distance2, settle, slow, speedOf, square, substeps, type Disc } from '../discs';
import type { Seat } from '../engine';

export const BALL = 18;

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
  wallBounce: 0.55,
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

/** Whether a piece can lie there: on the board, clear of walls and water and not over the hole. */
export function canRest(p: Point, radius: number, hole: Hole, tuning: Tuning = DEFAULTS) {
  return (
    p.x >= radius &&
    p.x <= WIDTH - radius &&
    p.y >= radius &&
    p.y <= HEIGHT - radius &&
    distance2(p, hole.cup) > square(tuning.cup) &&
    !hole.walls.some((wall) => touches(wall, p, radius)) &&
    !hole.water.some((area) => isIn(p, area))
  );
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
        hitEdges(p, tuning.wallBounce);
        for (const wall of hole.walls) hitWall(p, wall, tuning.wallBounce);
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
      allows: (p, radius) => canRest(p, radius, hole, tuning),
      reach: HEIGHT,
    });
    const end = read();
    frame?.(end);
    return { end: end as unknown as Pieces, steps: step, drops, touched };
  }
  throw new Error('Unreachable step limit');
}
