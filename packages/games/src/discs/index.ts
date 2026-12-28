// Round pieces that slide, collide and stop: what the caps games share. The arithmetic rule of
// ADR 0022 applies here. Each game keeps its own board, its own step and its own tuning.
export interface Point {
  x: number;
  y: number;
}
/** Velocities are per fixed step. */
export interface Disc extends Point {
  vx: number;
  vy: number;
  radius: number;
  mass: number;
}

export const square = (n: number) => n * n;
export const distance2 = (a: Point, b: Point) => square(a.x - b.x) + square(a.y - b.y);
export const speedOf = ({ vx, vy }: Disc) => Math.sqrt(vx * vx + vy * vy);

/** How many parts to split a step into, so no disc can move more than `reach` in one. */
export function substeps(discs: readonly Disc[], reach: number) {
  // All kinetic energy could transfer to the lightest disc during this step.
  let energy = 0;
  let lightest = Infinity;
  for (const p of discs) {
    energy += p.mass * (p.vx * p.vx + p.vy * p.vy);
    lightest = Math.min(lightest, p.mass);
  }
  return 1 + Math.floor(Math.sqrt(energy / lightest) / reach);
}

// Elastic impulse along the line of centres, with restitution. Separate even if the
// discs are already moving apart, but only apply the impulse once.
export function collide(a: Disc, b: Disc, bounce: number): boolean {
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

/** Slows a disc for one step. False once it is still. */
export function slow(p: Disc, friction: number, brake: (speed: number) => number): boolean {
  const speed = speedOf(p);
  if (!speed) return false;
  const scale = Math.max(0, 1 - friction - brake(speed) / speed);
  p.vx *= scale;
  p.vy *= scale;
  return scale > 0;
}

/** Where discs may rest on a game's board. */
export interface Board {
  /** Rounds to integers and moves the point inside the board. */
  place(p: Point, radius: number): void;
  /** Whether a disc may rest there, other discs aside. */
  allows(p: Point, radius: number): boolean;
  /** How far from its place a disc may be moved to find a free one. */
  reach: number;
}

function free(p: Point, radius: number, discs: readonly Disc[], count: number, board: Board) {
  if (!board.allows(p, radius)) return false;
  for (let i = 0; i < count; i++) {
    const other = discs[i]!;
    if (distance2(p, other) < square(radius + other.radius)) return false;
  }
  return true;
}

// Rounding can wedge a disc in a chain against a wall. Search expanding square
// perimeters until no point in an unvisited ring could be closer than the best one.
function nearest(disc: Disc, discs: readonly Disc[], index: number, board: Board) {
  const origin = { x: disc.x, y: disc.y };
  let best = Infinity;
  function check(dx: number, dy: number) {
    const d2 = dx * dx + dy * dy;
    if (d2 >= best) return;
    const p = { x: origin.x + dx, y: origin.y + dy };
    if (!free(p, disc.radius, discs, index, board)) return;
    best = d2;
    disc.x = p.x;
    disc.y = p.y;
  }
  for (let n = 1; n * n < best && n <= board.reach; n++) {
    for (let i = -n; i < n; i++) {
      check(i, -n);
      check(n, i);
      check(-i, n);
      check(-n, -i);
    }
  }
}

/** Moves resting discs to integer positions where none overlap. */
export function settle(discs: readonly Disc[], board: Board): void {
  for (const p of discs) board.place(p, p.radius);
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
        board.place(a, a.radius);
        board.place(b, b.radius);
        changed = true;
      }
    }
    if (!changed) break;
  }
  // Earlier pieces are frozen, so this pass cannot introduce new penetrations.
  for (let i = 0; i < discs.length; i++) {
    const p = discs[i]!;
    if (!free(p, p.radius, discs, i, board)) nearest(p, discs, i, board);
  }
}
