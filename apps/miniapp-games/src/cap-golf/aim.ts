// Cap Golf's caps, shots and walls for the shared slingshot.
import {
  CAP,
  HEIGHT,
  MAX_SHOT,
  MIN_SHOT,
  WALL,
  WIDTH,
  roundedShot,
  type Hole,
  type Move,
  type Point,
} from '@xesmona/games/cap-golf';
import { firstContact, type Shots } from '../slingshot/aim';

/** Each player has one cap, number 0 for the slingshot. */
export const SHOTS: Shots = {
  radius: CAP,
  min: MIN_SHOT,
  max: MAX_SHOT,
  round: (cap, x, y, limit) => ({ cap, ...roundedShot(x, y, limit) }),
};

/** Where a cap shot from `from` first touches the other cap, a wall or the edge. */
export function contactOf(hole: Hole, from: Point, rival: Point | null, { dx, dy }: Move) {
  const strength = Math.hypot(dx, dy);
  const ux = dx / strength,
    uy = dy / strength;
  const edge = Math.min(
    ux === 0 ? Infinity : ((ux > 0 ? WIDTH - CAP : CAP) - from.x) / ux,
    uy === 0 ? Infinity : ((uy > 0 ? HEIGHT - CAP : CAP) - from.y) / uy,
  );
  return firstContact(
    from,
    { cap: 0, dx, dy },
    CAP,
    rival ? [{ ...rival, radius: CAP }] : [],
    edge,
    hole.walls.map((wall) => ({ ...wall, radius: WALL })),
  );
}
