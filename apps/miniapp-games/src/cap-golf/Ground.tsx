// Cap Golf's ground: the grass, sand, water, walls and the hole itself, for the board's SVG.
import {
  HEIGHT,
  WALL,
  WIDTH,
  shapeOf,
  type Area,
  type Hole,
  type Point,
} from '@xesmona/games/cap-golf';
import { memo, useState } from 'react';

/** The drawing, with a 16-unit margin for the edge around the board. */
export const VIEW = { left: -16, top: -16, width: WIDTH + 32, height: HEIGHT + 32 };

/** An area's real outline, `grow` units larger or, if negative, smaller. */
function outline(area: Area, grow = 0) {
  const { left, top, right, bottom, radius } = shapeOf(area);
  return {
    x: left - grow,
    y: top - grow,
    width: right - left + 2 * grow,
    height: bottom - top + 2 * grow,
    rx: Math.max(0, radius + grow),
  };
}
/** The same outline with its top edge lower, so that the shade above it makes it look sunk. */
function sunk(area: Area, depth: number) {
  const shape = outline(area);
  return { ...shape, y: shape.y + depth, height: shape.height - depth };
}

/** A bunker: raked sand, lower than the grass. Around it there is only darker grass. */
function Sand({ area }: { area: Area }) {
  const { left, top, right, bottom } = area;
  const rows = Math.max(1, Math.floor((bottom - top - 40) / 36));
  const gap = (bottom - top - 20) / (rows + 0.5);
  const grains: string[] = [];
  for (let y = top + 34, row = 0; y <= bottom - 16; y += 32, row++)
    for (let x = left + (row % 2 ? 44 : 22), i = row; x <= right - 20; x += 46, i++)
      // Out of line, but the same every time.
      grains.push(`M${x + ((i * 7) % 5) - 2} ${y + ((i * 5) % 7) - 3}h.1`);
  return (
    <>
      <rect {...outline(area, 9)} fill="#3f7f3b" />
      <rect {...outline(area)} fill="#c9a561" />
      <rect {...sunk(area, 14)} fill="#efd9a0" />
      <path d={grains.join('')} stroke="#b9975a" strokeWidth="6" strokeLinecap="round" />
      <path
        d={Array.from({ length: rows }, (_, i) => {
          const y = top + 20 + gap * (i + 0.8);
          return `M${left + 24} ${y}Q${(left + right) / 2} ${y - 26} ${right - 24} ${y}`;
        }).join('')}
        fill="none"
        stroke="#dcc084"
        strokeWidth="6"
        strokeLinecap="round"
      />
    </>
  );
}

const wavePhase = () => ({ animationDelay: `-${Math.round(performance.now())}ms` });

/** What floats on a pond, from 0 to 1 along each side: two waves, then two lily pads. */
const TALL = [
  [0.46, 0.2],
  [0.56, 0.84],
  [0.68, 0.43],
  [0.32, 0.63],
] as const;
const WIDE = [
  [0.19, 0.5],
  [0.61, 0.5],
  [0.4, 0.42],
  [0.82, 0.56],
] as const;

/** A pond with lily pads. Its reeds are on the grass, to leave the edge of the water in sight. */
function Water({ area }: { area: Area }) {
  const { left, top, right, bottom } = area;
  // The board is mounted again for each shot: the waves go on from where they were.
  const [phase] = useState(wavePhase);
  const width = right - left,
    height = bottom - top;
  // The right half of the board mirrors the left one.
  const mirror = left + right > WIDTH;
  const [wave, otherWave, flower, pad] = (width > 2 * height ? WIDE : TALL).map(([x, y]) => ({
    x: left + width * (mirror ? 1 - x : x),
    y: top + height * y,
  })) as [Point, Point, Point, Point];
  const side = mirror ? -1 : 1;
  const bank = mirror ? left : right;
  return (
    <>
      <rect {...outline(area, 12)} fill="#3a7a36" />
      <rect {...outline(area)} fill="#3a8fcb" />
      <path
        className="golf-waves"
        style={phase}
        d={[wave, otherWave].map(({ x, y }) => `M${x - 22} ${y}q11-11 22 0t22 0`).join('')}
        fill="none"
        stroke="#c4e8f7"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <ellipse cx={flower.x} cy={flower.y} rx="17" ry="12" fill="#6cbd57" />
      <circle cx={flower.x} cy={flower.y - 5} r="6.5" fill="#f7b7cf" />
      <ellipse cx={pad.x} cy={pad.y} rx="19" ry="13" fill="#6cbd57" />
      <path
        d={`M${bank - side * 5} ${bottom + 10}v-26M${bank + side * 5} ${bottom + 5}v-42M${bank + side * 16} ${bottom + 8}v-30`}
        stroke="#28602a"
        strokeWidth="6"
        strokeLinecap="round"
      />
    </>
  );
}

/** Kept between the frames of a shot, which don't change it. */
export const Ground = memo(function Ground({ hole, cup }: { hole: Hole; cup: number }) {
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
        <clipPath id="golf-field">
          <rect width={WIDTH} height={HEIGHT} />
        </clipPath>
      </defs>
      <rect x="-16" y="-16" width={WIDTH + 32} height={HEIGHT + 32} rx="20" fill="#7a4d2b" />
      <rect width={WIDTH} height={HEIGHT} fill="url(#golf-grass)" />
      <g clipPath="url(#golf-field)">
        {hole.sand.map((area) => (
          <Sand key={`${area.left} ${area.top}`} area={area} />
        ))}
        {hole.water.map((area) => (
          <Water key={`${area.left} ${area.top}`} area={area} />
        ))}
      </g>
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
          <g key={`${from.x} ${from.y}`} strokeLinecap="round" data-wall="">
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
});
