// Cap Golf's caps and shots for the shared slingshot.
import {
  BALL,
  CAP,
  HEIGHT,
  MAX_SHOT,
  MIN_SHOT,
  WALL,
  WIDTH,
  roundedShot,
  shapeOf,
  type Area,
  type Hole,
  type Pieces,
  type Shot,
} from '@xesmona/games/cap-golf';
import { firstContact, type Segment, type Shots } from '../slingshot/aim';

/** Each player has one cap, number 0 for the slingshot. */
export const SHOTS: Shots = {
  radius: CAP,
  min: MIN_SHOT,
  max: MAX_SHOT,
  round: (cap, x, y, limit) => ({ cap, ...roundedShot(x, y, limit) }),
};

/**
 * How the pull turns into strength: higher than in the other caps games, for finer soft shots with a
 * stronger strongest one.
 */
export const CURVE = 1.5;

/** The outline of a pond: the sides inside its round corners, as thick as the corners are round. */
function banks(area: Area): Segment[] {
  const { left, top, right, bottom, radius } = shapeOf(area);
  const x = [left + radius, right - radius] as const,
    y = [top + radius, bottom - radius] as const;
  const corners = [
    { x: x[0], y: y[0] },
    { x: x[1], y: y[0] },
    { x: x[1], y: y[1] },
    { x: x[0], y: y[1] },
  ];
  return (
    corners
      .map((from, i) => ({ from, to: corners[(i + 1) % 4]!, radius }))
      // A narrow pond is all corners on its short sides.
      .filter(({ from, to }) => from.x !== to.x || from.y !== to.y)
  );
}

/**
 * Where the shooter's cap first touches the other cap, a ball, a wall or the edge, or sinks: water
 * takes it when its centre gets there.
 */
export function contactOf(hole: Hole, pieces: Pieces, { seat, dx, dy }: Shot) {
  const from = pieces[seat];
  const strength = Math.hypot(dx, dy);
  const ux = dx / strength,
    uy = dy / strength;
  const edge = Math.min(
    ux === 0 ? Infinity : ((ux > 0 ? WIDTH - CAP : CAP) - from.x) / ux,
    uy === 0 ? Infinity : ((uy > 0 ? HEIGHT - CAP : CAP) - from.y) / uy,
  );
  const others = pieces.flatMap((p, i) =>
    p && i !== seat ? [{ ...p, radius: i < 2 ? CAP : BALL }] : [],
  );
  const move = { cap: 0, dx, dy };
  const water = firstContact(from, move, 0, [], edge, hole.water.flatMap(banks));
  return firstContact(
    from,
    move,
    CAP,
    others,
    Math.hypot(water.x - from.x, water.y - from.y),
    hole.walls.map((wall) => ({ ...wall, radius: WALL })),
  );
}
