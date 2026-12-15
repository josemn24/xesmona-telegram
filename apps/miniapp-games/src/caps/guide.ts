import type { Point } from '@xesmona/games/caps';

export interface GuideSettings {
  line: number;
  circle: number;
  fade: number;
  opacity: number;
  circleOpacity: number;
}

export const PROGRESSIVE_GUIDE: GuideSettings = {
  line: 400,
  circle: 300,
  fade: 100,
  opacity: 1,
  circleOpacity: 0.72,
};

// A hard cutoff is inclusive. Fade over the last "fade" units of each cue.
export function guideGeometry(
  origin: Point,
  contact: Point,
  settings: GuideSettings = PROGRESSIVE_GUIDE,
) {
  const x = contact.x - origin.x,
    y = contact.y - origin.y;
  const distance = Math.hypot(x, y);
  const { line, circle, fade, opacity, circleOpacity } = settings;
  const fraction = distance > line ? line / distance : 1;
  const visible = circle > 0 && distance <= circle;
  const alpha =
    visible && fade > 0
      ? Math.min(1, (circle - distance) / Math.min(fade, circle))
      : Number(visible);
  return {
    end: fraction === 1 ? contact : { x: origin.x + x * fraction, y: origin.y + y * fraction },
    opacity: line > 0 ? opacity : 0,
    circleOpacity: alpha * circleOpacity,
    gradient:
      line > 0 && fade > 0 && distance > Math.max(0, line - fade)
        ? {
            end: { x: origin.x + (x * line) / distance, y: origin.y + (y * line) / distance },
            start: Math.max(0, 1 - fade / line),
          }
        : null,
  };
}
