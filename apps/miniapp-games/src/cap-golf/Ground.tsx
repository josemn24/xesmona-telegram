// Golf's ground: the grass, sand, water, walls and the hole itself, for the board's SVG.
import { HEIGHT, WALL, WIDTH, type Hole } from '@xesmona/games/cap-golf';
import type { ReactNode } from 'react';

/** The drawing, with a 16-unit margin for the edge around the board. */
export const VIEW = { left: -16, top: -16, width: WIDTH + 32, height: HEIGHT + 32 };

/** `children` are marks on the grass, under the hole and the walls. */
export function Ground({ hole, cup, children }: { hole: Hole; cup: number; children?: ReactNode }) {
  return (
    <>
      <defs>
        <pattern id="golf-grass" width="200" height="200" patternUnits="userSpaceOnUse">
          <rect width="200" height="200" fill="#5fa655" />
          <rect width="200" height="100" fill="#69b05e" />
        </pattern>
        <radialGradient id="golf-cup">
          <stop stopColor="#0a1209" />
          <stop offset=".8" stopColor="#152113" />
          <stop offset="1" stopColor="#2b3f27" />
        </radialGradient>
      </defs>
      <rect x="-16" y="-16" width={WIDTH + 32} height={HEIGHT + 32} rx="20" fill="#7a4d2b" />
      <rect width={WIDTH} height={HEIGHT} fill="url(#golf-grass)" />
      {hole.sand.map(({ left, top, right, bottom }) => (
        <rect
          key={`${left} ${top}`}
          x={left}
          y={top}
          width={right - left}
          height={bottom - top}
          fill="#ecd59a"
          stroke="#cdb06d"
          strokeWidth="4"
        />
      ))}
      {hole.water.map(({ left, top, right, bottom }) => (
        <rect
          key={`${left} ${top}`}
          x={left}
          y={top}
          width={right - left}
          height={bottom - top}
          fill="#3a8fcb"
          stroke="#2a6d9f"
          strokeWidth="4"
        />
      ))}
      {children}
      <circle
        cx={hole.cup.x}
        cy={hole.cup.y}
        r={cup}
        fill="url(#golf-cup)"
        stroke="#f4f8ee"
        strokeWidth="4"
        data-cup=""
      />
      {hole.walls.map(({ from, to }) => {
        const line = { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
        return (
          <g key={`${from.x} ${from.y}`} strokeLinecap="round">
            <line
              {...line}
              transform="translate(0 7)"
              stroke="#1d3318"
              strokeOpacity=".4"
              strokeWidth={2 * WALL}
            />
            <line {...line} stroke="#7a4d2b" strokeWidth={2 * WALL} />
            <line {...line} stroke="#a8703f" strokeWidth={WALL} />
          </g>
        );
      })}
    </>
  );
}
