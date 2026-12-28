// Shared by the server, replay and the development pitch. See ADR 0022. Positions are
// in pitch units; velocities are per fixed step, never per screen refresh.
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

export type { Point };

export const WIDTH = 600;
export const HEIGHT = 1000;
export const GOAL_LEFT = 200;
export const GOAL_RIGHT = 400;
export const GOAL_DEPTH = 50;
export const CAP = 32;
export const BALL = 18;
export const POST = 8;
export const TEAM = 5;
export const HZ = 120;
export const STEP_LIMIT = 10 * HZ;
export const MIN_SHOT = 32;
export const MAX_SHOT = 1000;

export interface Position {
  caps: Point[];
  ball: Point;
}
export interface Move {
  cap: number;
  dx: number;
  dy: number;
}
export interface Shot extends Move {
  seat: Seat;
}
export interface Simulation {
  end: Position;
  steps: number;
  // The simulation ends at the scoring substep. The caller handles the next kick-off.
  goal: Seat | null;
  goalStep: number | null;
}

// Tactical is shared by matches, bot simulations and client replays.
export const DEFAULTS = {
  speed: 21,
  friction: 0.007,
  ballFriction: 0.007,
  ballBrake: 0.045,
  ballEndBrake: 0.018,
  bounce: 0.8,
  ballMass: 0.6,
  capWallBounce: 0.55,
  capCapBounce: 0.6,
  firstHitRetention: 0.7,
};
export type Tuning = typeof DEFAULTS;

export interface ShotObserver {
  capWall(): void;
  firstHit(speed: number): void;
}

export const POSTS = [
  { x: GOAL_LEFT, y: 0 },
  { x: GOAL_RIGHT, y: 0 },
  { x: GOAL_LEFT, y: HEIGHT },
  { x: GOAL_RIGHT, y: HEIGHT },
];

export function mirror({ x, y }: Point): Point {
  return { x: WIDTH - x, y: HEIGHT - y };
}

const inMouth = (x: number) => x > GOAL_LEFT && x < GOAL_RIGHT;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function walls(p: Disc, tuning: Tuning, observer?: ShotObserver) {
  const bounce = p.radius === CAP ? tuning.capWallBounce : tuning.bounce;
  const r = p.radius;
  if (p.x < r) {
    if (r === CAP) observer?.capWall();
    p.x = r;
    p.vx = Math.abs(p.vx) * bounce;
  }
  if (p.x > WIDTH - r) {
    if (r === CAP) observer?.capWall();
    p.x = WIDTH - r;
    p.vx = -Math.abs(p.vx) * bounce;
  }
  if (r === BALL && inMouth(p.x)) return;
  if (p.y < r) {
    if (r === CAP) observer?.capWall();
    p.y = r;
    p.vy = Math.abs(p.vy) * bounce;
  }
  if (p.y > HEIGHT - r) {
    if (r === CAP) observer?.capWall();
    p.y = HEIGHT - r;
    p.vy = -Math.abs(p.vy) * bounce;
  }
}

function posts(p: Disc, bounce: number) {
  const gap = p.radius + POST;
  if (p.y > gap && p.y < HEIGHT - gap) return;
  for (const post of POSTS) {
    const d2 = distance2(p, post);
    if (d2 >= gap * gap) continue;
    const d = Math.sqrt(d2);
    const nx = d ? (p.x - post.x) / d : 0;
    const ny = d ? (p.y - post.y) / d : post.y ? -1 : 1;
    p.x = post.x + nx * gap;
    p.y = post.y + ny * gap;
    const speed = p.vx * nx + p.vy * ny;
    if (speed < 0) {
      p.vx -= (1 + bounce) * speed * nx;
      p.vy -= (1 + bounce) * speed * ny;
    }
  }
}

function read(discs: Disc[]): Position {
  const coords = ({ x, y }: Point) => ({ x, y });
  return { caps: discs.slice(0, TEAM * 2).map(coords), ball: coords(discs[TEAM * 2]!) };
}

const board: Board = {
  place(p, r) {
    p.x = clamp(Math.round(p.x), r, WIDTH - r);
    // A non-goal may rest with its centre up to the goal line, never past it (that is a goal).
    const inset = r === BALL && inMouth(p.x) ? 0 : r;
    p.y = clamp(Math.round(p.y), inset, HEIGHT - inset);
  },
  allows(p, r) {
    const inset = r === BALL && inMouth(p.x) ? 0 : r;
    if (p.x < r || p.x > WIDTH - r || p.y < inset || p.y > HEIGHT - inset) return false;
    return POSTS.every((post) => distance2(p, post) >= square(r + POST));
  },
  reach: HEIGHT + BALL,
};

export function simulate(
  before: Position,
  shot: Shot,
  tuning = DEFAULTS,
  frame?: (value: Position) => void,
  observer?: ShotObserver,
): Simulation {
  const discs: Disc[] = before.caps.map(({ x, y }) => ({
    x,
    y,
    vx: 0,
    vy: 0,
    radius: CAP,
    mass: 1,
  }));
  const ball = { ...before.ball, vx: 0, vy: 0, radius: BALL, mass: tuning.ballMass };
  discs.push(ball);
  // Blend into a lighter rolling resistance below 2 units/step. A positive
  // floor still brings the ball to rest in finite time.
  const ballBrake = (speed: number) =>
    tuning.ballBrake + (tuning.ballEndBrake - tuning.ballBrake) * Math.max(0, 1 - speed / 2);
  const capBrake = () => 0.045;
  let firstHit = true;
  const moving = discs[shot.seat * TEAM + shot.cap]!;
  moving.vx = (shot.dx * tuning.speed) / MAX_SHOT;
  moving.vy = (shot.dy * tuning.speed) / MAX_SHOT;
  for (let step = 1; step <= STEP_LIMIT; step++) {
    const parts = substeps(discs, BALL / 2);
    for (let part = 0; part < parts; part++) {
      for (const p of discs) {
        p.x += p.vx / parts;
        p.y += p.vy / parts;
        walls(p, tuning, observer);
        posts(p, tuning.bounce);
      }
      for (let i = 0; i < discs.length; i++) {
        for (let j = i + 1; j < discs.length; j++) {
          const a = discs[i]!,
            b = discs[j]!;
          // The ball is last. Dampen only the first cap to impart an impulse, after transfer.
          if (
            collide(a, b, b === ball ? tuning.bounce : tuning.capCapBounce) &&
            b === ball &&
            firstHit
          ) {
            firstHit = false;
            observer?.firstHit(speedOf(ball));
            a.vx *= tuning.firstHitRetention;
            a.vy *= tuning.firstHitRetention;
          }
        }
      }
      for (const p of discs) {
        walls(p, tuning, observer);
        posts(p, tuning.bounce);
      }
      // A goal once the centre crosses the line: caps can't enter the goal, so a ball resting
      // deeper would be nearly out of reach (ADR 0022).
      if (inMouth(ball.x) && (ball.y < 0 || ball.y > HEIGHT)) {
        const end = read(discs);
        frame?.(end);
        return { end, steps: step, goal: ball.y < 0 ? 0 : 1, goalStep: step };
      }
    }
    let rolling = false;
    for (const p of discs) {
      const friction = p === ball ? tuning.ballFriction : tuning.friction;
      if (slow(p, friction, p === ball ? ballBrake : capBrake)) rolling = true;
    }
    if (!rolling || step === STEP_LIMIT) {
      settle(discs, board);
      const end = read(discs);
      frame?.(end);
      return { end, steps: step, goal: null, goalStep: null };
    }
    if (frame) frame(read(discs));
  }
  throw new Error('Unreachable step limit');
}
