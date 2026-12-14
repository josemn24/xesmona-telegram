// The server chooses a shot. The client only replays the saved vector (ADRs 0005 and 0022).
import { other, pick, type BotLevel, type Seat } from '../engine';
import { applyMove, maxShot, roundedShot, outcome, type State } from './engine';
import {
  BALL,
  CAP,
  GOAL_LEFT,
  GOAL_RIGHT,
  HEIGHT,
  MAX_SHOT,
  MIN_SHOT,
  TEAM,
  WIDTH,
  type Move,
  type Point,
} from './physics';

export const HARD_BUDGET_MS = 50;
const contact = BALL + CAP;
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
const team = (state: State, seat: Seat) => state.caps.slice(seat * TEAM, (seat + 1) * TEAM);
const goal = (seat: Seat) => ({ x: WIDTH / 2, y: seat === 0 ? 0 : HEIGHT });
const postsInside = [WIDTH / 2, GOAL_LEFT + 40, GOAL_RIGHT - 40];

function shot(cap: number, direction: number, power: number): Move {
  // Leave one unit for rounding both components to integers.
  const length = Math.max(MIN_SHOT + 1, Math.min(MAX_SHOT - 1, power));
  return {
    cap,
    dx: Math.round(Math.cos(direction) * length),
    dy: Math.round(Math.sin(direction) * length),
  };
}

function limited(state: State, move: Move): Move {
  const max = maxShot(state);
  if (max === MAX_SHOT) return move;
  const length = Math.hypot(move.dx, move.dy);
  if (length <= max) return move;
  return roundedShot(move.cap, (move.dx * max) / length, (move.dy * max) / length, max);
}

function easy(state: State, seat: Seat, rng: () => number) {
  const close = team(state, seat)
    .map((origin, cap) => ({ cap, origin, range: distance(origin, state.ball) }))
    .sort((a, b) => a.range - b.range);
  const { cap, origin } = pick(close.slice(0, 2), rng);
  return limited(
    state,
    shot(cap, angle(origin, state.ball) + (rng() - 0.5) * 0.78, 180 + rng() * 730),
  );
}

// Clearance for the moving disc along a straight segment, including the end points.
function clear(state: State, origin: Point, target: Point, radius: number, kicker: Point) {
  const dx = target.x - origin.x,
    dy = target.y - origin.y;
  const length2 = dx * dx + dy * dy;
  return state.caps.every((p) => {
    if (p === kicker) return true;
    const t = Math.min(
      1,
      Math.max(0, ((p.x - origin.x) * dx + (p.y - origin.y) * dy) / (length2 || 1)),
    );
    return Math.hypot(p.x - origin.x - t * dx, p.y - origin.y - t * dy) >= CAP + radius;
  });
}

// Aim the centre of the cap one contact radius behind the ball along its intended path.
function contactPoint(ball: Point, travel: number) {
  return { x: ball.x - contact * Math.cos(travel), y: ball.y - contact * Math.sin(travel) };
}

function direct(state: State, seat: Seat, targets: Point[]) {
  let best: { cap: number; direction: number; quality: number } | undefined;
  const { ball } = state;
  team(state, seat).forEach((origin, cap) => {
    for (const target of targets) {
      const travel = angle(ball, target);
      const hit = contactPoint(ball, travel);
      if (hit.x < CAP || hit.x > WIDTH - CAP || hit.y < CAP || hit.y > HEIGHT - CAP) continue;
      const direction = angle(origin, hit);
      const transfer = Math.cos(direction - travel);
      if (
        transfer < 0.35 ||
        !clear(state, origin, hit, CAP, origin) ||
        !clear(state, ball, target, BALL, origin)
      )
        continue;
      const quality = transfer - distance(origin, hit) / (2 * HEIGHT);
      if (!best || quality > best.quality) best = { cap, direction, quality };
    }
  });
  return best;
}

function normal(state: State, seat: Seat, rng: () => number) {
  const { x, y } = goal(seat);
  const attack = direct(
    state,
    seat,
    postsInside.map((x) => ({ x, y })),
  );
  const error = (rng() - 0.5) * 0.08;
  const power = 790 + rng() * 205;
  if (attack) return limited(state, shot(attack.cap, attack.direction + error, power));

  // Try short, open lanes upfield. With no lane, choose the safest straight clearance.
  const upfield = Math.max(
    BALL,
    Math.min(HEIGHT - BALL, state.ball.y + (seat === 0 ? -1 : 1) * 180),
  );
  const clearance = direct(
    state,
    seat,
    [x, CAP, WIDTH - CAP].map((x) => ({ x, y: upfield })),
  );
  if (clearance) return limited(state, shot(clearance.cap, clearance.direction + error, power));
  const straight = team(state, seat).map((origin, cap) =>
    limited(state, shot(cap, angle(origin, state.ball) + error, power)),
  );
  return bestShot(state, seat, straight, rng);
}

// Wins, draws and losses on shot 60 take precedence over field position.
function value(state: State, seat: Seat, move: Move) {
  const result = applyMove(state, seat, move);
  if (!result.ok) throw Error(result.reason);
  const next = result.state;
  // A goal on the last shot is best even when it can only rescue a draw.
  if (next.score[seat] > state.score[seat]) return Infinity;
  if (next.score[other(seat)] > state.score[other(seat)]) return -Infinity;
  const end = outcome(next);
  if (end) return end === 'draw' ? 0 : end.winner === seat ? HEIGHT : -HEIGHT;
  const own = goal(other(seat));
  const cover = Math.min(...team(next, seat).map((p) => distance(p, own)));
  return distance(next.ball, own) - distance(next.ball, goal(seat)) - 0.25 * cover;
}

export function bestShot(state: State, seat: Seat, moves: Iterable<Move>, rng: () => number) {
  let best = -Infinity;
  const tied: Move[] = [];
  for (const move of moves) {
    const score = value(state, seat, move);
    if (score > best) {
      best = score;
      tied.length = 0;
    }
    if (score === best) tied.push(move);
    // More goals cannot improve the result. Keep a choice of scoring shots.
    if (best === Infinity && tied.length >= 8) break;
  }
  return pick(tied, rng);
}

function* candidates(state: State, seat: Seat, rng: () => number) {
  const caps = team(state, seat);
  const { ball } = state;
  const { x, y } = goal(seat);
  // Start with direct shots and bank shots off either side wall.
  for (const target of [...postsInside, 2 * BALL - x, 2 * (WIDTH - BALL) - x]) {
    const hit = contactPoint(ball, angle(ball, { x: target, y }));
    for (const [cap, origin] of caps.entries()) yield shot(cap, angle(origin, hit), 975);
  }
  // Sweep the angular width of the ball, from head-on to grazing contacts.
  for (const power of [995, 820, 650]) {
    for (let i = -10; i <= 10; i++) {
      for (const [cap, origin] of caps.entries()) {
        const offset = Math.asin((i / 10) * Math.min(1, contact / distance(origin, ball)));
        yield shot(cap, angle(origin, ball) + offset, power);
      }
    }
  }
  // Include indirect hits through other caps and off the boards.
  while (true) {
    for (const [cap, origin] of caps.entries()) {
      const direction =
        rng() < 0.5
          ? rng() * 2 * Math.PI
          : angle(origin, ball) +
            Math.asin((rng() * 2 - 1) * Math.min(1, contact / distance(origin, ball)));
      yield shot(cap, direction, 450 + rng() * 550);
    }
  }
}

export function chooseMove(
  state: State,
  seat: Seat,
  level: BotLevel,
  rng = Math.random,
  // Fixed sample size for reproducible comparisons, time budget for live games.
  trials?: number,
): Move {
  if (level === 'easy') return easy(state, seat, rng);
  if (level === 'normal') return normal(state, seat, rng);
  function* search() {
    const deadline = Date.now() + HARD_BUDGET_MS;
    let count = 0;
    for (const move of candidates(state, seat, rng)) {
      yield limited(state, move);
      count++;
      if (trials === undefined ? Date.now() >= deadline : count >= trials) break;
    }
  }
  return bestShot(state, seat, search(), rng);
}
