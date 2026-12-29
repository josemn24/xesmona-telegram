// Pulling a cap back like a slingshot, for the caps games: which cap, how strong, where it first
// hits and the room to pull it. Each game says how its shots are in `Shots`.
export interface Point {
  x: number;
  y: number;
}
export interface Shot {
  cap: number;
  dx: number;
  dy: number;
}
/** A game's caps and shots, from its engine. */
export interface Shots {
  /** A cap's radius, in board units. */
  radius: number;
  min: number;
  max: number;
  /** An in-range vector as the engine takes it. */
  round(cap: number, x: number, y: number, limit: number): Shot;
}

export interface PowerSettings {
  variant: 'original' | 'minimal' | 'live' | 'context';
  fixed: boolean;
  buzz: boolean;
  exponent?: number;
}

export const DEFAULT_POWER: PowerSettings = { variant: 'context', fixed: true, buzz: true };

export function powerLabel(
  max: number,
  variant: PowerSettings['variant'],
  move: Shot,
  limit: number,
  capped: boolean,
) {
  if (capped && limit < max && (variant === 'context' || variant === 'live')) return 'MAX';
  if (variant !== 'live') return null;
  const percent = Math.round((Math.hypot(move.dx, move.dy) * 100) / max);
  return Math.min(percent, (limit * 100) / max - (capped ? 0 : 1)) + '%';
}

export const DEFAULT_PULL = 64;
export const DEFAULT_EXPONENT = 1.2;
export const DEFAULT_TOUCH = 24;

/**
 * The nearest of `caps` to `p`, or null. `p` is in board coordinates; scale is CSS pixels per unit.
 * A cap that is out of the game is null: it can't be picked, and the rest keep their numbers.
 */
export function pick(
  caps: readonly (Point | null)[],
  radius: number,
  p: Point,
  scale: number,
  touch = DEFAULT_TOUCH,
) {
  let nearest = Math.max(touch / scale, radius);
  let picked: number | null = null;
  caps.forEach((c, i) => {
    if (!c) return;
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d <= nearest) {
      nearest = d;
      picked = i;
    }
  });
  return picked as number | null;
}

export interface Pull {
  /** CSS pixels from the cap's centre to full power. */
  pull: number;
  limit: number;
  fixed: boolean;
  exponent: number;
}

/**
 * `travel` is how far the pointer has moved on screen since it touched down, in CSS pixels. It is
 * measured on screen because an edge zoom moves the pitch under a still finger.
 */
export function aim(
  shots: Shots,
  cap: number,
  centre: Point,
  travel: number,
  p: Point,
  scale: number,
  { pull, limit, fixed, exponent }: Pull,
) {
  const x = centre.x - p.x,
    y = centre.y - p.y;
  const length = Math.hypot(x, y);
  if (length <= shots.radius || travel < 4) return null;
  // Anchor the pull at the piece centre even when grabbed on the outer edge.
  // Reserve the inside of the disc for cancellation.
  const fraction = ((length - shots.radius) * scale) / Math.max(1, pull - shots.radius * scale);
  const requested =
    (exponent === 1 ? fraction : fraction ** exponent) * (fixed ? shots.max : limit);
  const strength = Math.min(limit, Math.max(shots.min, requested));
  return {
    move: shots.round(cap, (x / length) * strength, (y / length) * strength, limit),
    capped: requested >= limit,
  };
}

/** A straight wall with round ends; `radius` is half its thickness. */
export interface Segment {
  from: Point;
  to: Point;
  radius: number;
}

/**
 * Where the centre of a cap going from `centre` along `move` first touches a circle or a wall, or
 * stops at `reach` units: the board's edge, or any finite length on a board without edges.
 */
export function firstContact(
  centre: Point,
  move: Shot,
  radius: number,
  circles: readonly (Point & { radius: number })[],
  reach: number,
  walls: readonly Segment[] = [],
) {
  const strength = Math.hypot(move.dx, move.dy);
  const ux = move.dx / strength,
    uy = move.dy / strength;
  let length = reach;
  for (const wall of walls) {
    const x = wall.to.x - wall.from.x,
      y = wall.to.y - wall.from.y;
    const size = Math.hypot(x, y);
    // How far the cap is from the wall's line, and how fast it gets there.
    const away = ((centre.y - wall.from.y) * x - (centre.x - wall.from.x) * y) / size;
    const speed = (uy * x - ux * y) / size;
    if (away * speed >= 0) continue;
    const at = Math.max(0, (Math.abs(away) - wall.radius - radius) / Math.abs(speed));
    const along =
      ((centre.x + ux * at - wall.from.x) * x + (centre.y + uy * at - wall.from.y) * y) / size;
    if (along >= 0 && along <= size) length = Math.min(length, at);
  }
  const ends = walls.flatMap(({ from, to, radius: r }) => [
    { ...from, radius: r },
    { ...to, radius: r },
  ]);
  for (const circle of [...circles, ...ends]) {
    const x = circle.x - centre.x,
      y = circle.y - centre.y;
    const proj = x * ux + y * uy;
    const normal = x * uy - y * ux;
    const sq = (circle.radius + radius) ** 2 - normal * normal;
    if (sq >= 0 && proj > 0) length = Math.min(length, Math.max(0, proj - Math.sqrt(sq)));
  }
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
