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

export interface PowerSettings {
  variant: 'original' | 'minimal' | 'live' | 'context';
  fixed: boolean;
  buzz: boolean;
  exponent?: number;
}

export const DEFAULT_POWER: PowerSettings = { variant: 'context', fixed: true, buzz: true };

export function powerLabel(
  variant: PowerSettings['variant'],
  move: Move,
  limit: number,
  capped: boolean,
) {
  if (capped && limit < MAX_SHOT && (variant === 'context' || variant === 'live')) return 'MAX';
  if (variant !== 'live') return null;
  const percent = Math.round((Math.hypot(move.dx, move.dy) * 100) / MAX_SHOT);
  return Math.min(percent, (limit * 100) / MAX_SHOT - (capped ? 0 : 1)) + '%';
}

export const DEFAULT_PULL = 64;
export const DEFAULT_EXPONENT = 1.2;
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

/**
 * `travel` is how far the pointer has moved on screen since it touched down, in CSS pixels. It is
 * measured on screen because an edge zoom moves the pitch under a still finger.
 */
export function aim(
  cap: number,
  centre: Point,
  travel: number,
  p: Point,
  scale: number,
  pull = DEFAULT_PULL,
  limit: number = MAX_SHOT,
  fixed = DEFAULT_POWER.fixed,
  exponent = DEFAULT_EXPONENT,
) {
  const x = centre.x - p.x,
    y = centre.y - p.y;
  const length = Math.hypot(x, y);
  if (length <= CAP || travel < 4) return null;
  // Anchor the pull at the piece centre even when grabbed on the outer edge.
  // Reserve the inside of the disc for cancellation.
  const fraction = ((length - CAP) * scale) / Math.max(1, pull - CAP * scale);
  const requested = (exponent === 1 ? fraction : fraction ** exponent) * (fixed ? MAX_SHOT : limit);
  const strength = Math.min(limit, Math.max(MIN_SHOT, requested));
  return {
    move: roundedShot(cap, (x / length) * strength, (y / length) * strength, limit),
    capped: requested >= limit,
  };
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

export const EDGE_GUTTER = 6;
export const MIN_ZOOM = 0.75;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface Zoom {
  scale: number;
  /** Transform origin, in CSS pixels from the pitch element's top-left corner. */
  x: number;
  y: number;
}

/**
 * The zoom-out that leaves room to pull a cap fully. All in CSS pixels: the cap's centre on screen,
 * the untransformed pitch element and the viewport. On each axis where the cap is closer than
 * `need` to an edge of the screen, the pitch shrinks towards its opposite side, which moves the cap
 * away from that edge; on an axis with room the origin is the cap itself, so it doesn't move.
 * `null` when the cap already has room on every side (the usual case).
 */
export function edgeZoom(
  cap: Point,
  box: Box,
  viewport: { width: number; height: number },
  need: number,
  minScale = MIN_ZOOM,
): Zoom | null {
  function axis(at: number, size: number, start: number, length: number) {
    const before = at < need,
      after = size - at < need;
    // Too small a screen for either side: nothing a zoom can fix on this axis.
    if (before === after) return { scale: 1, origin: at };
    // The cap must end at `need` from the near edge: origin + scale * (at - origin) = target.
    const origin = before ? start + length : start;
    const target = before ? need : size - need;
    return { scale: (origin - target) / (origin - at), origin };
  }
  const x = axis(cap.x, viewport.width, box.left, box.width);
  const y = axis(cap.y, viewport.height, box.top, box.height);
  const scale = Math.max(minScale, Math.min(1, x.scale, y.scale));
  if (scale > 0.995) return null;
  return { scale, x: x.origin - box.left, y: y.origin - box.top };
}
