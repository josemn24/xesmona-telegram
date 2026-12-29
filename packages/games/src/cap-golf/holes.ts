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
  // The bridge: a strip of grass over the water, with a way straight in.
  {
    tee: { x: 160, y: 900 },
    cup: { x: 430, y: 150 },
    walls: [],
    sand: [],
    water: [
      { left: 0, top: 440, right: 230, bottom: 600 },
      { left: 370, top: 440, right: 600, bottom: 600 },
    ],
  },
  // The U-turn: up one side of a long wall and down the other.
  {
    tee: { x: 110, y: 900 },
    cup: { x: 440, y: 800 },
    walls: [{ from: { x: 230, y: 1000 }, to: { x: 230, y: 330 } }],
    sand: [{ left: 380, top: 120, right: 560, bottom: 260 }],
    water: [],
  },
  // The alley: the hole is at the end of a narrow way between two walls.
  {
    tee: { x: 120, y: 900 },
    cup: { x: 300, y: 120 },
    walls: [
      { from: { x: 235, y: 0 }, to: { x: 235, y: 330 } },
      { from: { x: 365, y: 0 }, to: { x: 365, y: 330 } },
    ],
    sand: [],
    water: [],
  },
];
