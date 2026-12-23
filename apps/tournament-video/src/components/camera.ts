import { Easing, interpolate } from 'remotion';

/** Where the camera is at a second: how close, and the point it looks at, from 0 to 1. */
export interface Look {
  at: number;
  zoom: number;
  x: number;
  y: number;
}

/** Goes smoothly from one look to the next. */
export function cameraAt(seconds: number, looks: readonly Look[]): Omit<Look, 'at'> {
  const times = looks.map(({ at }) => at);
  const along = (value: (look: Look) => number) =>
    interpolate(seconds, times, looks.map(value), {
      easing: Easing.inOut(Easing.ease),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  return { zoom: along(({ zoom }) => zoom), x: along(({ x }) => x), y: along(({ y }) => y) };
}

/** As CSS, for a layer with its origin at the top left. It never shows what is beyond the edges. */
export function cameraTransform({ zoom, x, y }: Omit<Look, 'at'>): string {
  const start = (centre: number) =>
    Math.min(Math.max(centre - 0.5 / zoom, 0), 1 - 1 / zoom) * zoom * -100;
  return `translate(${start(x)}%, ${start(y)}%) scale(${zoom})`;
}
