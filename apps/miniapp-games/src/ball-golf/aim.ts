// What a shot would first touch in golf with a ball and, if it is a ball, where that ball would go.
import { BALL, type Pieces, type Shot } from '@xesmona/games/ball-golf';
import { CAP, HEIGHT, WALL, WIDTH, type Hole, type Point } from '@xesmona/games/cap-golf';
import { firstContact } from '../slingshot/aim';

export function preview(hole: Hole, pieces: Pieces, { seat, dx, dy }: Shot) {
  const from = pieces[seat];
  const strength = Math.hypot(dx, dy);
  const ux = dx / strength,
    uy = dy / strength;
  const edge = Math.min(
    ux === 0 ? Infinity : ((ux > 0 ? WIDTH - CAP : CAP) - from.x) / ux,
    uy === 0 ? Infinity : ((uy > 0 ? HEIGHT - CAP : CAP) - from.y) / uy,
  );
  const others = pieces.flatMap((p, piece) =>
    p && piece !== seat ? [{ ...p, piece, radius: piece < 2 ? CAP : BALL }] : [],
  );
  const contact = firstContact(
    from,
    { cap: 0, dx, dy },
    CAP,
    others,
    edge,
    hole.walls.map((wall) => ({ ...wall, radius: WALL })),
  );
  const hit = others.find(
    (p) => p.piece >= 2 && Math.hypot(p.x - contact.x, p.y - contact.y) < CAP + BALL + 0.01,
  );
  return { contact, ball: hit ? { piece: hit.piece, ...pathOf(contact, hit) } : null };
}

/** A ball leaves along the line between the centres. */
function pathOf(cap: Point, ball: Point) {
  const x = ball.x - cap.x,
    y = ball.y - cap.y;
  const d = Math.hypot(x, y);
  return { from: { x: ball.x, y: ball.y }, ux: x / d, uy: y / d };
}
