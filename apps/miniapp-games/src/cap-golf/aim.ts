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
  type Hole,
  type Pieces,
  type Shot,
} from '@xesmona/games/cap-golf';
import { firstContact, type Shots } from '../slingshot/aim';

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

/** Where the shooter's cap first touches the other cap, a ball, a wall or the edge. */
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
  return firstContact(
    from,
    { cap: 0, dx, dy },
    CAP,
    others,
    edge,
    hole.walls.map((wall) => ({ ...wall, radius: WALL })),
  );
}
