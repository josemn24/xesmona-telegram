// Cap Golf's holes, one for each match (docs/games/cap-golf.md), in board units. Only data:
// `physics.ts` plays on them. In all of them the right half mirrors the left one.
import type { Point } from '../discs';

export const WIDTH = 600;
export const HEIGHT = 1000;

/** A rectangle of sand or water, its sides included. Its corners are round: see `shapeOf`. */
export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** How round the corners of sand and water are. */
const CORNER = 45;
/**
 * The real outline of sand or water, for the physics and the drawing. A side on the edge of the board
 * goes on past it, so that there it has no corners.
 */
export function shapeOf({ left, top, right, bottom }: Area): Area & { radius: number } {
  const radius = Math.min(CORNER, (right - left) / 2, (bottom - top) / 2);
  return {
    left: left === 0 ? -radius : left,
    top: top === 0 ? -radius : top,
    right: right === WIDTH ? WIDTH + radius : right,
    bottom: bottom === HEIGHT ? HEIGHT + radius : bottom,
    radius,
  };
}

/** A line with a thickness (`WALL`) and round ends, at any angle. */
export interface Wall {
  from: Point;
  to: Point;
}
export interface Hole {
  name: string;
  /** The centre of the hole itself. */
  cup: Point;
  walls: readonly Wall[];
  sand: readonly Area[];
  water: readonly Area[];
}

const mirrored = (area: Area): readonly Area[] => [
  area,
  { ...area, left: WIDTH - area.right, right: WIDTH - area.left },
];

const bothSides = ({ from, to }: Wall): readonly Wall[] => [
  { from, to },
  { from: { x: WIDTH - to.x, y: to.y }, to: { x: WIDTH - from.x, y: from.y } },
];

/** A match saves its place here, so new holes go at the end. */
export const HOLES: readonly Hole[] = [
  {
    // Water in the straight way from the balls to the hole. A strong shot straight up goes into it.
    name: 'The pond',
    cup: { x: 300, y: 170 },
    walls: [],
    sand: mirrored({ left: 60, top: 170, right: 190, bottom: 300 }),
    water: [{ left: 255, top: 400, right: 345, bottom: 550 }],
  },
  {
    // Between water, with a short wall in the straight way.
    name: 'The bridge',
    cup: { x: 300, y: 170 },
    walls: [{ from: { x: 275, y: 330 }, to: { x: 325, y: 330 } }],
    sand: [],
    water: mirrored({ left: 0, top: 440, right: 150, bottom: 580 }),
  },
  {
    // Sand all around: it is hard to get to the hole, and hard to go past it.
    name: 'The bunker',
    cup: { x: 300, y: 230 },
    walls: [{ from: { x: 270, y: 450 }, to: { x: 330, y: 450 } }],
    sand: [{ left: 180, top: 110, right: 420, bottom: 350 }],
    water: [],
  },
  {
    // The way in is from behind: past the hole and back, or off the top edge.
    name: 'The castle',
    cup: { x: 300, y: 200 },
    walls: [
      { from: { x: 190, y: 310 }, to: { x: 410, y: 310 } },
      ...bothSides({ from: { x: 190, y: 180 }, to: { x: 190, y: 310 } }),
    ],
    sand: [],
    // The moat.
    water: [{ left: 190, top: 345, right: 410, bottom: 400 }],
  },
  {
    // Around the first wall, and back to the middle for the gap between the next two.
    name: 'The maze',
    cup: { x: 300, y: 250 },
    walls: [
      { from: { x: 210, y: 620 }, to: { x: 390, y: 620 } },
      { from: { x: 300, y: 540 }, to: { x: 300, y: 620 } },
      ...bothSides({ from: { x: 0, y: 440 }, to: { x: 110, y: 440 } }),
      { from: { x: 230, y: 150 }, to: { x: 370, y: 150 } },
    ],
    sand: mirrored({ left: 0, top: 480, right: 130, bottom: 600 }),
    water: [],
  },
  {
    // Short walls at an angle, which turn the ball aside.
    name: 'The pinball',
    cup: { x: 300, y: 200 },
    walls: [
      ...bothSides({ from: { x: 265, y: 580 }, to: { x: 300, y: 545 } }),
      ...bothSides({ from: { x: 110, y: 470 }, to: { x: 170, y: 410 } }),
      ...bothSides({ from: { x: 200, y: 360 }, to: { x: 240, y: 320 } }),
      ...bothSides({ from: { x: 90, y: 250 }, to: { x: 130, y: 210 } }),
    ],
    sand: [],
    water: [],
  },
];
