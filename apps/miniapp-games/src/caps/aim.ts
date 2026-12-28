// Cap Football's caps, shots and walls for the shared slingshot.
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
import * as slingshot from '../slingshot/aim';
import {
  DEFAULT_EXPONENT,
  DEFAULT_POWER,
  DEFAULT_PULL,
  type PowerSettings,
  type Shots,
} from '../slingshot/aim';

export {
  DEFAULT_EXPONENT,
  DEFAULT_POWER,
  DEFAULT_PULL,
  DEFAULT_TOUCH,
  EDGE_GUTTER,
  MIN_ZOOM,
  edgeZoom,
  type PowerSettings,
  type Zoom,
} from '../slingshot/aim';

export const SHOTS: Shots = { radius: CAP, min: MIN_SHOT, max: MAX_SHOT, round: roundedShot };

export const powerLabel = (
  variant: PowerSettings['variant'],
  move: Move,
  limit: number,
  capped: boolean,
) => slingshot.powerLabel(MAX_SHOT, variant, move, limit, capped);

/** The five caps of a seat. */
export const team = (position: Position, seat: Seat) =>
  position.caps.slice(seat * TEAM, (seat + 1) * TEAM);

export const pick = (position: Position, seat: Seat, p: Point, scale: number, touch?: number) =>
  slingshot.pick(team(position, seat), CAP, p, scale, touch);

export const aim = (
  cap: number,
  centre: Point,
  travel: number,
  p: Point,
  scale: number,
  pull = DEFAULT_PULL,
  limit: number = MAX_SHOT,
  fixed = DEFAULT_POWER.fixed,
  exponent = DEFAULT_EXPONENT,
) => slingshot.aim(SHOTS, cap, centre, travel, p, scale, { pull, limit, fixed, exponent });

/** Ray against the inset walls and the circles expanded by the moving cap's radius. */
export function firstContact(board: Position, index: number, move: Move) {
  const centre = board.caps[index]!;
  const strength = Math.hypot(move.dx, move.dy);
  const ux = move.dx / strength,
    uy = move.dy / strength;
  const wall = Math.min(
    ux === 0 ? Infinity : ((ux > 0 ? WIDTH - CAP : CAP) - centre.x) / ux,
    uy === 0 ? Infinity : ((uy > 0 ? HEIGHT - CAP : CAP) - centre.y) / uy,
  );
  const circles = [
    ...board.caps.filter((_, i) => i !== index).map((p) => ({ ...p, radius: CAP })),
    { ...board.ball, radius: BALL },
    ...POSTS.map((p) => ({ ...p, radius: POST })),
  ];
  return slingshot.firstContact(centre, move, CAP, circles, wall);
}
