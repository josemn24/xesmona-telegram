import type { Seat } from '@xesmona/games';
import {
  BALL,
  CAP,
  TEAM,
  HEIGHT,
  WIDTH,
  MAX_SHOT,
  MIN_SHOT,
  roundedShot,
  POST,
  POSTS,
  type Point,
  type Position,
  type Move,
} from '@xesmona/games/caps';

export const DEFAULT_PULL = 48;
export const DEFAULT_TOUCH = 24;

// The caller has already rotated coordinates for the second seat. Scale is CSS pixels per unit.
export function pick(
  position: Position,
  seat: Seat,
  p: Point,
  scale: number,
  touch = DEFAULT_TOUCH,
) {
  let nearest = Math.max(touch / scale, CAP);
  let picked: number | null = null;
  for (let i = 0; i < TEAM; i++) {
    const c = position.caps[seat * TEAM + i]!;
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d <= nearest) {
      nearest = d;
      picked = i;
    }
  }
  return picked;
}

export function aim(
  cap: number,
  centre: Point,
  start: Point,
  p: Point,
  scale: number,
  pull = DEFAULT_PULL,
  limit: number = MAX_SHOT,
): Move | null {
  const x = centre.x - p.x,
    y = centre.y - p.y;
  const length = Math.hypot(x, y);
  if (length <= CAP || Math.hypot(start.x - p.x, start.y - p.y) * scale < 4) return null;
  // Anchor the pull at the piece centre even when grabbed on the outer edge.
  // Reserve the inside of the disc for cancellation.
  const fraction = ((length - CAP) * scale) / Math.max(1, pull - CAP * scale);
  const strength = Math.min(limit, Math.max(MIN_SHOT, fraction * limit));
  return roundedShot(cap, (x / length) * strength, (y / length) * strength, limit);
}

/** Ray against the inset walls and the circles expanded by the moving cap's radius. */
export function firstContact(board: Position, index: number, move: Move) {
  const centre = board.caps[index]!;
  const strength = Math.hypot(move.dx, move.dy);
  const ux = move.dx / strength,
    uy = move.dy / strength;
  let length = Math.min(
    ux === 0 ? Infinity : ((ux > 0 ? WIDTH - CAP : CAP) - centre.x) / ux,
    uy === 0 ? Infinity : ((uy > 0 ? HEIGHT - CAP : CAP) - centre.y) / uy,
  );
  function hit(other: Point, r: number) {
    const x = other.x - centre.x,
      y = other.y - centre.y;
    const proj = x * ux + y * uy;
    const normal = x * uy - y * ux;
    const sq = (r + CAP) ** 2 - normal * normal;
    if (sq >= 0 && proj > 0) length = Math.min(length, Math.max(0, proj - Math.sqrt(sq)));
  }
  board.caps.forEach((p, i) => {
    if (index !== i) hit(p, CAP);
  });
  hit(board.ball, BALL);
  POSTS.forEach((p) => hit(p, POST));
  return { x: centre.x + ux * length, y: centre.y + uy * length };
}
