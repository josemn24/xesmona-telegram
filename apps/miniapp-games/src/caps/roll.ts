import { BALL, type Position } from '@xesmona/games/caps';

// Twelve pentagons centred on the vertices of an icosahedron, in camera space.
type Vector = readonly [number, number, number];
export type Skin = readonly Vector[][];
const fifth = (2 * Math.PI) / 5;
function patch(tilt: number, azimuth: number) {
  const c = Math.cos(azimuth),
    s = Math.sin(azimuth);
  return Array.from({ length: 5 }, (_, i): Vector => {
    const a = i * fifth;
    const x = Math.sin(0.36) * Math.cos(a),
      y = Math.sin(0.36) * Math.sin(a),
      z = Math.cos(0.36);
    const u = x * Math.cos(tilt) + z * Math.sin(tilt);
    return [c * u - s * y, s * u + c * y, z * Math.cos(tilt) - x * Math.sin(tilt)];
  });
}
const hemisphere = [
  patch(0, -Math.PI / 2),
  ...Array.from({ length: 5 }, (_, i) => patch(Math.atan(2), i * fifth - Math.PI / 2)),
];
export const initialSkin: Skin = [
  ...hemisphere,
  ...hemisphere.map((face) => face.map(([x, y, z]): Vector => [-x, -y, -z])),
];

// Rotate around the axis perpendicular to travel, including changes of direction
// after impacts. Integrate simulation steps, independent of display refresh rate.
export function roll(skin: Skin, dx: number, dy: number): Skin {
  const distance = Math.hypot(dx, dy);
  if (!distance) return skin;
  const u = dx / distance,
    v = dy / distance;
  const c = Math.cos(distance / BALL),
    s = Math.sin(distance / BALL);
  return skin.map((face) =>
    face.map(([x, y, z]): Vector => {
      const along = x * u + y * v;
      const delta = along * (c - 1) + z * s;
      return [x + u * delta, y + v * delta, z * c - along * s];
    }),
  );
}

export function rotations(frames: Position[], start: Skin) {
  let skin = start;
  return frames.map(({ ball }, i) => {
    if (i) {
      const last = frames[i - 1]!.ball;
      skin = roll(skin, ball.x - last.x, ball.y - last.y);
    }
    return skin;
  });
}

// Project visible panels onto the ball. Pin hidden corners to the silhouette.
export function panels(skin: Skin) {
  return skin
    .filter((face) => face.some((p) => p[2] > 0))
    .map(
      (face) =>
        face
          .map(([x, y, z], i) => {
            const r = z < 0 ? BALL / Math.hypot(x, y) : BALL;
            return (i ? 'L' : 'M') + (x * r).toFixed(2) + ' ' + (y * r).toFixed(2);
          })
          .join('') + 'Z',
    )
    .join('');
}
