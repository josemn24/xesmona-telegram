// Shared by the server, replay and the development pitch. See ADR 0022. Positions are
// in pitch units; velocities are per fixed step, never per screen refresh.
import type { Seat } from '../engine';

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

export interface Point {
  x: number;
  y: number;
}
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

interface Disc extends Point {
  vx: number;
  vy: number;
  radius: number;
  mass: number;
}

const square = (n: number) => n * n;
const distance2 = (a: Point, b: Point) => square(a.x - b.x) + square(a.y - b.y);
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

// Elastic impulse along the line of centres, with restitution. Separate even if the
// discs are already moving apart, but only apply the impulse once.
function collide(a: Disc, b: Disc, bounce: number): boolean {
  const gap = a.radius + b.radius;
  const d2 = distance2(a, b);
  if (d2 >= gap * gap) return false;
  const d = Math.sqrt(d2);
  const nx = d ? (b.x - a.x) / d : 1;
  const ny = d ? (b.y - a.y) / d : 0;
  const share = b.mass / (a.mass + b.mass);
  const push = gap - d;
  a.x -= push * share * nx;
  a.y -= push * share * ny;
  b.x += push * (1 - share) * nx;
  b.y += push * (1 - share) * ny;
  const relative = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (relative <= 0) return false;
  const impulse = relative * (1 + bounce);
  a.vx -= impulse * share * nx;
  a.vy -= impulse * share * ny;
  b.vx += impulse * (1 - share) * nx;
  b.vy += impulse * (1 - share) * ny;
  return true;
}

function read(discs: Disc[]): Position {
  const coords = ({ x, y }: Point) => ({ x, y });
  return { caps: discs.slice(0, TEAM * 2).map(coords), ball: coords(discs[TEAM * 2]!) };
}

function within(p: Point, r: number) {
  p.x = clamp(Math.round(p.x), r, WIDTH - r);
  // A non-goal may rest with its centre up to the goal line, never past it (that is a goal).
  const inset = r === BALL && inMouth(p.x) ? 0 : r;
  p.y = clamp(Math.round(p.y), inset, HEIGHT - inset);
}

function free(point: Point, r: number, discs: Disc[], count: number) {
  const inset = r === BALL && inMouth(point.x) ? 0 : r;
  if (point.x < r || point.x > WIDTH - r || point.y < inset || point.y > HEIGHT - inset)
    return false;
  for (const post of POSTS) if (distance2(point, post) < square(r + POST)) return false;
  for (let i = 0; i < count; i++) {
    const other = discs[i]!;
    if (distance2(point, other) < square(r + other.radius)) return false;
  }
  return true;
}

// Rounding can wedge a disc in a chain against a wall. Search expanding square
// perimeters until no point in an unvisited ring could be closer than the best one.
function nearest(disc: Disc, discs: Disc[], index: number) {
  const origin = { x: disc.x, y: disc.y };
  let best = Infinity;
  function check(dx: number, dy: number) {
    const d2 = dx * dx + dy * dy;
    if (d2 >= best) return;
    const p = { x: origin.x + dx, y: origin.y + dy };
    if (!free(p, disc.radius, discs, index)) return;
    best = d2;
    disc.x = p.x;
    disc.y = p.y;
  }
  for (let n = 1; n * n < best && n <= HEIGHT + BALL; n++) {
    for (let i = -n; i < n; i++) {
      check(i, -n);
      check(n, i);
      check(-i, n);
      check(-n, -i);
    }
  }
}

function settle(discs: Disc[]): Position {
  for (const p of discs) within(p, p.radius);
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let i = 0; i < discs.length; i++) {
      const a = discs[i]!;
      for (let j = i + 1; j < discs.length; j++) {
        const b = discs[j]!;
        const r = a.radius + b.radius;
        const d2 = distance2(a, b);
        if (d2 >= r * r) continue;
        const d = Math.sqrt(d2);
        const half = (r - d + 1) / 2;
        const x = d ? ((b.x - a.x) * half) / d : half,
          y = d ? ((b.y - a.y) * half) / d : 0;
        a.x -= x;
        a.y -= y;
        b.x += x;
        b.y += y;
        within(a, a.radius);
        within(b, b.radius);
        changed = true;
      }
    }
    if (!changed) break;
  }
  // Earlier pieces are frozen, so this pass cannot introduce new penetrations.
  for (let i = 0; i < discs.length; i++) {
    const p = discs[i]!;
    if (!free(p, p.radius, discs, i)) nearest(p, discs, i);
  }
  return read(discs);
}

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
  let firstHit = true;
  const moving = discs[shot.seat * TEAM + shot.cap]!;
  moving.vx = (shot.dx * tuning.speed) / MAX_SHOT;
  moving.vy = (shot.dy * tuning.speed) / MAX_SHOT;
  for (let step = 1; step <= STEP_LIMIT; step++) {
    // All kinetic energy could transfer to the lightest disc during this step.
    let energy = 0;
    for (const p of discs) energy += p.mass * (p.vx * p.vx + p.vy * p.vy);
    const parts = 1 + Math.floor(Math.sqrt(energy / Math.min(1, ball.mass)) / (BALL / 2));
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
            observer?.firstHit(Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy));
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
      const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      if (!speed) continue;
      // Blend into a lighter rolling resistance below 2 units/step. A positive
      // floor still brings the ball to rest in finite time.
      const brake =
        p === ball
          ? tuning.ballBrake + (tuning.ballEndBrake - tuning.ballBrake) * Math.max(0, 1 - speed / 2)
          : 0.045;
      const friction = p === ball ? tuning.ballFriction : tuning.friction;
      const scale = Math.max(0, 1 - friction - brake / speed);
      p.vx *= scale;
      p.vy *= scale;
      if (scale > 0) rolling = true;
    }
    if (!rolling || step === STEP_LIMIT) {
      const end = settle(discs);
      frame?.(end);
      return { end, steps: step, goal: null, goalStep: null };
    }
    if (frame) frame(read(discs));
  }
  throw new Error('Unreachable step limit');
}
