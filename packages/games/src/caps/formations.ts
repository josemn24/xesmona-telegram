// Kick-off formations (ADR 0023). Coordinates are for seat 0, which defends the bottom goal;
// seat 1 gets its formation turned round. Pure data and arithmetic: no physics, no randomness.
import { mirror, WIDTH, type Point, type Position } from './physics';

/** The formations a player may choose, in display order. */
export const FORMATION_IDS = ['balanced', 'attacking', 'defensive', 'diamond'] as const;
export type FormationId = (typeof FORMATION_IDS)[number];
/**
 * F3 is never offered or accepted from a client. Rounds start with it until the setup phase is
 * switched on, and matches already under way keep it (ADR 0023).
 */
export type Layout = FormationId | 'f3';
export const DEFAULT_FORMATION: FormationId = 'balanced';

/**
 * How a formation varies. `pairs`: the forward pair and the defender pair move in x and y.
 * `central`: the outer pair moves in x and y, the central back and forward in y only.
 */
interface Formation {
  kind: 'pairs' | 'central';
  /** The left piece of the outer pair (its partner mirrors it). */
  outer: Point;
  /** `pairs`: the left defender. `central`: the central back and forward, on x = 300. */
  inner: Point;
  forward?: number;
}

export const KEEPER: Point = { x: 300, y: 928 };
const centre = WIDTH / 2;

const FORMATIONS: Record<Layout, Formation> = {
  f3: { kind: 'pairs', outer: { x: 120, y: 645 }, inner: { x: 205, y: 790 } },
  balanced: { kind: 'pairs', outer: { x: 175, y: 660 }, inner: { x: 220, y: 880 } },
  attacking: {
    kind: 'central',
    outer: { x: 195, y: 665 },
    inner: { x: centre, y: 815 },
    forward: 665,
  },
  defensive: {
    kind: 'central',
    outer: { x: 150, y: 795 },
    inner: { x: centre, y: 795 },
    forward: 700,
  },
  diamond: {
    kind: 'central',
    outer: { x: 135, y: 720 },
    inner: { x: centre, y: 820 },
    forward: 650,
  },
};

const pair = (p: Point): Point[] => [p, { x: WIDTH - p.x, y: p.y }];

/**
 * One team at the bottom of the pitch. The offsets are drawn in the engine's order: the outer
 * piece's x and y, then the defender's x and y (`pairs`) or the central back's and forward's y
 * (`central`). Piece order keeps `last.cap` meaningful: keeper, defenders, forwards for `pairs`
 * (F3's order); keeper, central back, outer pair, central forward for `central`.
 */
export function team(id: Layout, [i, j, k, l]: readonly number[]): Point[] {
  const { kind, outer, inner, forward } = FORMATIONS[id];
  const wings = pair({ x: outer.x + i!, y: outer.y + j! });
  if (kind === 'pairs') return [KEEPER, ...pair({ x: inner.x + k!, y: inner.y + l! }), ...wings];
  return [KEEPER, { x: centre, y: inner.y + k! }, ...wings, { x: centre, y: forward! + l! }];
}

/** Both teams and the ball. One set of four offsets is shared by both teams. */
export function layout(formations: readonly [Layout, Layout], offset = () => 0): Position {
  const d = [offset(), offset(), offset(), offset()];
  return {
    caps: [...team(formations[0], d), ...team(formations[1], d).map(mirror)],
    ball: { x: centre, y: 500 },
  };
}

/** F3 for both teams: today's kick-off. */
export function kickoff(offset = () => 0): Position {
  return layout(['f3', 'f3'], offset);
}
