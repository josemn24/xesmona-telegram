// The vector a player's pull becomes. Not in `index.ts`: it isn't part of the physics, whose
// arithmetic rule (ADR 0022) doesn't allow `Math.sign`.

/** Rounds a vector to integers without pushing its length past `min` or `max`. */
export function roundedVector(x: number, y: number, min: number, max: number) {
  let dx = Math.round(x),
    dy = Math.round(y);
  const d2 = dx * dx + dy * dy;
  const adjust = d2 > max * max ? -1 : d2 < min * min ? 1 : 0;
  if (Math.abs(dx) >= Math.abs(dy)) dx += adjust * Math.sign(dx);
  else dy += adjust * Math.sign(dy);
  return { dx, dy };
}
