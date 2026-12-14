// The server chooses a shot. The client only replays the saved vector (ADRs 0005 and 0022).
import { other, pick, type BotLevel, type Seat } from '../engine';
import {
  applyMove,
  isSetup,
  maxShot,
  normalise,
  roundedShot,
  outcome,
  type CapsMove,
  type State,
} from './engine';
import { FORMATION_IDS } from './formations';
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

const radians = Math.PI / 180;
const profiles = {
  easy: { error: 4 * radians, min: 650, max: 960 },
  normal: { error: 2 * radians, min: 750, max: 990 },
};
type Profile = typeof profiles.easy;
function aimError(rng: () => number, error: number) {
  return (rng() * 2 - 1) * error;
}
function powerFor(rng: () => number, profile: Profile) {
  return profile.min + rng() * (profile.max - profile.min);
}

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

function nearby(state: State, seat: Seat, rng: () => number, profile: Profile) {
  const close = team(state, seat)
    .map((origin, cap) => ({ cap, origin, range: distance(origin, state.ball) }))
    .sort((a, b) => a.range - b.range);
  const { cap, origin } = pick(close.slice(0, 2), rng);
  return limited(
    state,
    shot(cap, angle(origin, state.ball) + aimError(rng, profile.error), powerFor(rng, profile)),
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

function geometric(state: State, seat: Seat, rng: () => number, profile: Profile) {
  const { x, y } = goal(seat);
  const attack = direct(
    state,
    seat,
    postsInside.map((x) => ({ x, y })),
  );
  const error = aimError(rng, profile.error);
  const power = powerFor(rng, profile);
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
    if (best === Infinity && tied.length === 2) break;
  }
  return pick(tied, rng);
}

// Five caps × (three direct targets and two bank shots). Stop generating
// candidates as soon as bestShot has two scoring options.
export function* candidates(state: State, seat: Seat) {
  const caps = team(state, seat);
  const { x, y } = goal(seat);
  for (const target of [...postsInside, 2 * BALL - x, 2 * (WIDTH - BALL) - x]) {
    const hit = contactPoint(state.ball, angle(state.ball, { x: target, y }));
    for (const [cap, origin] of caps.entries())
      yield limited(state, shot(cap, angle(origin, hit), 975));
  }
}

function concedes(state: State, seat: Seat, move: Move) {
  return value(state, seat, move) === -Infinity;
}

// Prefer the nearer side wall. Check the tap too, since the ball could
// already be touching the cap on the goal line.
function tap(state: State, seat: Seat, cap: number): Move {
  const dx = state.caps[seat * TEAM + cap]!.x < WIDTH / 2 ? -80 : 80;
  const move = { cap, dx, dy: 0 };
  return concedes(state, seat, move) ? { ...move, dx: -dx } : move;
}

/**
 * The bot's move: during setup a formation picked at random, never from the opponent's choice
 * (ADR 0023); then a shot. `rng` is the server's random source.
 */
export function chooseMove(state: State, seat: Seat, level: BotLevel, rng = Math.random): CapsMove {
  const s = normalise(state);
  if (isSetup(s)) return { formation: pick(FORMATION_IDS, rng) };
  return chooseShot(s, seat, level, rng);
}

/** The bot's shot once the pieces are on the pitch. */
export function chooseShot(state: State, seat: Seat, level: BotLevel, rng = Math.random): Move {
  if (level === 'hard') {
    const best = bestShot(state, seat, candidates(state, seat), rng);
    const direction = Math.atan2(best.dy, best.dx) + aimError(rng, 1.5 * radians);
    const actual = limited(state, shot(best.cap, direction, Math.hypot(best.dx, best.dy)));
    if (!concedes(state, seat, actual)) return actual;
    return concedes(state, seat, best) ? tap(state, seat, best.cap) : best;
  }

  const plan = () => {
    const strategy = level === 'easy' && rng() >= 0.8 ? nearby : geometric;
    return strategy(state, seat, rng, profiles[level]);
  };
  const first = plan();
  if (!concedes(state, seat, first)) return first;
  const retry = plan();
  return concedes(state, seat, retry) ? tap(state, seat, first.cap) : retry;
}
