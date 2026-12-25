import { interpolate, useCurrentFrame } from 'remotion';
import { FPS } from '../timeline';

interface FingerProps {
  /** Where it taps, in % of the recording's crop. */
  x: number;
  y: number;
  /** When it taps, in seconds. */
  at: number;
}

const SIZE = 120;

/** A finger that comes, taps and goes, as in the clips of the games. */
export function Finger({ x, y, at }: FingerProps) {
  const since = useCurrentFrame() / FPS - at;
  const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  const opacity = interpolate(since, [-0.6, -0.35, 0.3, 0.5], [0, 1, 1, 0], clamp);
  const press = interpolate(since, [-0.08, 0, 0.12], [1, 0.72, 1], clamp);
  const away = interpolate(since, [-0.6, -0.12], [90, 0], clamp);
  return (
    <div
      style={{
        position: 'absolute',
        left: `${x}%`,
        top: `${y}%`,
        width: SIZE,
        height: SIZE,
        margin: -SIZE / 2,
        borderRadius: '50%',
        background: 'rgb(255 255 255 / 0.5)',
        border: '6px solid white',
        boxShadow: '0 4px 24px rgb(0 0 0 / 0.55)',
        opacity,
        transform: `translate(${away}px, ${away}px) scale(${press})`,
      }}
    />
  );
}
