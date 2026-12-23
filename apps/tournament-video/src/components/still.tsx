import type { ReactNode } from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  random,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { Snow, type Pane } from './snow';

/** What moves in each drawing of public/keyframes, in % of the picture. */
const ALIVE = {
  '01-xes-scroll': {
    flames: [
      [9, 72],
      [11, 16],
    ],
    // Around Xes, never over the face.
    panes: [
      [20, 4.5, 31, 29],
      [31, 4.5, 84, 8.5],
      [76, 8.5, 84, 29],
    ],
  },
  '02-room': {
    flames: [
      [16, 50],
      [13, 17],
    ],
    panes: [[31, 9, 84, 35]],
  },
  '07-xes-commitment': { flames: [], panes: [] },
  '08-calendar': { flames: [[14, 7]], panes: [] },
  '09-clock': { flames: [[14.5, 8]], panes: [] },
  '11-empty-chair': {
    flames: [
      [10, 66],
      [14, 16],
    ],
    panes: [[30, 7.5, 84, 29.5]],
  },
  '12-xes-invitation': {
    flames: [
      [12, 11],
      [6, 36],
    ],
    panes: [
      [31, 1, 42, 9],
      [79, 1, 88, 22],
    ],
  },
} satisfies Record<string, { flames: [number, number][]; panes: Pane[] }>;

interface StillProps {
  image: keyof typeof ALIVE;
  /** Zoom at the start and at the end. Keep it low: the artwork is 941 pixels wide. */
  zoom?: readonly [number, number];
  /** What the zoom goes towards, as CSS. */
  origin?: string;
  /** Darkens the picture, to put something over it. */
  dim?: number;
  /** Drawn on the picture: it moves with it. Positions in % match the artwork's. */
  children?: ReactNode;
}

/** The light of a candle or a lantern, which trembles. */
function Flame({ x, y }: { x: number; y: number }) {
  const frame = useCurrentFrame();
  // A new strength every few frames, and a soft way from one to the next.
  const step = frame / 5;
  const strength = (n: number) => random(`flame-${x}-${y}-${n}`);
  const opacity = interpolate(
    step % 1,
    [0, 1],
    [strength(Math.floor(step)), strength(Math.floor(step) + 1)],
  );
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${x}% ${y}%, #ff9a3c, transparent 26%)`,
        mixBlendMode: 'screen',
        opacity: 0.08 + opacity * 0.34,
      }}
    />
  );
}

/** A drawing that fills the screen, with a slow push into it, trembling lights and snow outside. */
export function Still({
  image,
  zoom = [1, 1.08],
  origin = 'center',
  dim = 0,
  children,
}: StillProps) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const scale = interpolate(frame, [0, durationInFrames], [...zoom]);
  const { flames, panes } = ALIVE[image];
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${scale})`, transformOrigin: origin }}>
        <Img
          src={staticFile(`keyframes/${image}.png`)}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
        {panes.length > 0 && <Snow panes={panes} />}
        {flames.map(([x, y]) => (
          <Flame key={`${x}-${y}`} x={x} y={y} />
        ))}
        {children}
      </AbsoluteFill>
      {dim > 0 && <AbsoluteFill style={{ backgroundColor: `rgb(16 27 57 / ${dim})` }} />}
    </AbsoluteFill>
  );
}
