import type { Move, Position } from '@xesmona/games/caps';
import { PROGRESSIVE_GUIDE, type GuideSettings } from './guide';

const original = { line: 1200, circle: 1200, fade: 0, opacity: 1, circleOpacity: 0.72 };
export const guides = {
  Original: original,
  'No Circle': { ...original, circle: 0 },
  Limited: { ...original, line: 300, circle: 300 },
  Progressive: PROGRESSIVE_GUIDE,
  Expert: { ...original, line: 0, circle: 0 },
} satisfies Record<string, GuideSettings>;
export type GuideName = keyof typeof guides;

export const controls = [
  ['line', 'Line length', 1200, 10],
  ['circle', 'Circle range', 1200, 10],
  ['fade', 'Fade length', 400, 10],
  ['opacity', 'Line opacity', 1, 0.01],
  ['circleOpacity', 'Circle opacity', 1, 0.01],
] as const;

// Both blue shooters have an unobstructed path to the same ball.
export const drill: Position = {
  ball: { x: 560, y: 477 },
  caps: [
    { x: 230, y: 890 },
    { x: 175, y: 140 },
    { x: 330, y: 540 },
    { x: 270, y: 600 },
    { x: 310, y: 70 },
    { x: 355, y: 325 },
    { x: 285, y: 385 },
    { x: 485, y: 325 },
    { x: 450, y: 375 },
    { x: 345, y: 635 },
  ],
};
export const shooters = new Map([
  [2, 'Near'],
  [0, 'Far'],
]);

// Absolute angle from a shot aimed through the centre of the ball.
export function aimError({ cap, dx, dy }: Move) {
  const origin = drill.caps[cap]!;
  const x = drill.ball.x - origin.x,
    y = drill.ball.y - origin.y;
  return (Math.atan2(Math.abs(x * dy - y * dx), x * dx + y * dy) * 180) / Math.PI;
}
