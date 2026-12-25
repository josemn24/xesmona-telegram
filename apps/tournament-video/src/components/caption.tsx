import type { ReactNode } from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLORS, DISPLAY, TEXT } from '../theme';
import { RIBBON } from './ribbon';

interface CaptionProps {
  children: ReactNode;
  /** A smaller line under it. */
  sub?: string | undefined;
  /** Or how far down it starts, in pixels, to leave a face clear. */
  at?: 'top' | 'bottom' | number;
  /** In seconds from the start of the take. */
  from?: number;
  /** When it goes, to leave its place to another. */
  until?: number;
  size?: number;
  /** On a dark red ribbon, for the key words. */
  ribbon?: boolean;
}

/** The big on-screen text, clear of the edges, where the phone's player puts its controls. */
export function Caption({
  children,
  sub,
  at = 'bottom',
  from = 0.3,
  until = Infinity,
  size = 112,
  ribbon = false,
}: CaptionProps) {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame() - from * fps;
  if (frame < 0 || frame >= (until - from) * fps) return null;
  const shown = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 14 });
  const shade = at === 'bottom' ? 'to top' : 'to bottom';
  return (
    <AbsoluteFill
      style={{
        justifyContent: at === 'bottom' ? 'flex-end' : 'flex-start',
        alignItems: 'center',
        padding: `${typeof at === 'number' ? at : 110}px 60px 170px`,
        background: ribbon
          ? undefined
          : `linear-gradient(${shade}, rgb(16 27 57 / 0.92) 8%, transparent 34%)`,
        opacity: shown,
      }}
    >
      <div
        style={{
          ...DISPLAY,
          fontSize: size,
          color: COLORS.cream,
          textAlign: 'center',
          textWrap: 'balance',
          textShadow: '0 4px 18px rgb(0 0 0 / 0.6)',
          transform: `translateY(${interpolate(shown, [0, 1], [40, 0])}px)`,
          ...(ribbon && RIBBON),
        }}
      >
        {children}
        {sub && (
          <div style={{ ...TEXT, fontSize: 64, marginTop: 14, textTransform: 'none' }}>{sub}</div>
        )}
      </div>
    </AbsoluteFill>
  );
}
