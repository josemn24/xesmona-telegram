// Cap Golf's holes (docs/games/cap-golf.md), in board units. Only data: `physics.ts` plays on it.
import type { Point } from '../discs';

/** A line with a thickness (`WALL`) and round ends, at any angle. */
export interface Wall {
  from: Point;
  to: Point;
}
/** A rectangle of sand or water, its sides included. */
export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Hole {
  /** Where both players' caps start. */
  tee: Point;
  /** The centre of the hole itself. */
  cup: Point;
  walls: readonly Wall[];
  sand: readonly Area[];
  water: readonly Area[];
}

export const HOLES: readonly Hole[] = [
  {
    tee: { x: 300, y: 900 },
    cup: { x: 300, y: 140 },
    walls: [{ from: { x: 200, y: 520 }, to: { x: 400, y: 520 } }],
    sand: [
      { left: 60, top: 220, right: 180, bottom: 360 },
      { left: 420, top: 220, right: 540, bottom: 360 },
    ],
    water: [],
  },
  {
    tee: { x: 170, y: 900 },
    cup: { x: 460, y: 160 },
    walls: [
      { from: { x: 0, y: 640 }, to: { x: 340, y: 640 } },
      { from: { x: 260, y: 340 }, to: { x: 600, y: 340 } },
    ],
    sand: [{ left: 40, top: 400, right: 180, bottom: 520 }],
    water: [],
  },
  {
    tee: { x: 300, y: 900 },
    cup: { x: 300, y: 150 },
    walls: [
      { from: { x: 180, y: 300 }, to: { x: 240, y: 240 } },
      { from: { x: 420, y: 300 }, to: { x: 360, y: 240 } },
    ],
    sand: [{ left: 400, top: 640, right: 560, bottom: 760 }],
    water: [{ left: 180, top: 450, right: 420, bottom: 580 }],
  },
];
