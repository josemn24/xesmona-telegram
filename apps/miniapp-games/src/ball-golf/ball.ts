// How a golf ball looks as it rolls: a white sphere with dimples and a stripe in its owner's colour.
// It turns like Cap Football's ball, which is the same size.
import { BALL, type Frame } from '@xesmona/games/ball-golf';
import { roll, type Skin } from '../caps/roll';

type Vector = Skin[number][number];

const DIMPLES = 44;
/** Spread evenly over the sphere: each turns by the golden angle from the one before. */
const dimples = Array.from({ length: DIMPLES }, (_, i): Vector => {
  const z = 1 - (2 * i + 1) / DIMPLES,
    r = Math.sqrt(1 - z * z),
    a = i * Math.PI * (3 - Math.sqrt(5));
  return [r * Math.cos(a), r * Math.sin(a), z];
});
/** A circle around the middle, tilted so that it shows from above. */
const tilt = 1.15;
const stripe = Array.from({ length: 37 }, (_, i): Vector => {
  const a = (i * Math.PI) / 18;
  return [Math.cos(a), Math.sin(a) * Math.cos(tilt), Math.sin(a) * Math.sin(tilt)];
});
export const initialSkin: Skin = [dimples, stripe];
/** Each seat's ball. */
export type Skins = readonly [Skin, Skin];
export const initialSkins: Skins = [initialSkin, initialSkin];

const at = (n: number) => (n * (BALL - 2)).toFixed(1);

/** The dimples and the stripe on the near side, as SVG paths. */
export function marks([dots, line]: Skin) {
  let near = false;
  return {
    // Lines without length: their round ends are the dots.
    dimples: dots!
      .filter(([, , z]) => z > 0.25)
      .map(([x, y]) => `M${at(x)} ${at(y)}h0`)
      .join(''),
    stripe: line!
      .map(([x, y, z]) => {
        const command = z < 0 ? '' : `${near ? 'L' : 'M'}${at(x)} ${at(y)}`;
        near = z >= 0;
        return command;
      })
      .join(''),
  };
}

/** Both balls in every frame of a shot. One that comes back from the water isn't rolled there. */
export function rolled(frames: readonly Frame[], start: Skins): Skins[] {
  let skins = start;
  return frames.map((frame, i) => {
    const turn = (seat: 0 | 1) => {
      const from = frames[i - 1]?.[seat + 2],
        to = frame[seat + 2];
      return from && to ? roll(skins[seat], to.x - from.x, to.y - from.y) : skins[seat];
    };
    return (skins = [turn(0), turn(1)]);
  });
}
