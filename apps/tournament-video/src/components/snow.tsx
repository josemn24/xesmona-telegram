import { useId } from 'react';
import { AbsoluteFill, random, useCurrentFrame, useVideoConfig } from 'remotion';

/** A part of the window with nothing in front: left, top, right and bottom, in % of the picture. */
export type Pane = [number, number, number, number];

const FLAKES = 110;

/** Snow falling outside: only behind the panes. `random` is seeded: every render is the same. */
export function Snow({ panes }: { panes: readonly Pane[] }) {
  const id = useId();
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  // The windows are all in the upper part.
  const fall = height * 0.4;
  return (
    <AbsoluteFill>
      <svg viewBox={`0 0 ${width} ${height}`}>
        <clipPath id={id}>
          {panes.map(([left, top, right, bottom]) => (
            <rect
              key={`${left}-${top}`}
              x={(left / 100) * width}
              y={(top / 100) * height}
              width={((right - left) / 100) * width}
              height={((bottom - top) / 100) * height}
            />
          ))}
        </clipPath>
        <g clipPath={`url(#${id})`} fill="white">
          {Array.from({ length: FLAKES }, (_, i) => {
            const radius = 1.5 + random(`size-${i}`) * 3.5;
            return (
              <circle
                key={i}
                cx={random(`x-${i}`) * width + Math.sin(frame / 30 + i) * 12}
                cy={(random(`y-${i}`) * fall + frame * (0.8 + radius / 2.5)) % fall}
                r={radius}
                opacity={0.35 + random(`light-${i}`) * 0.5}
              />
            );
          })}
        </g>
      </svg>
    </AbsoluteFill>
  );
}
