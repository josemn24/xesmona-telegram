// The calendar: a seal on each day (take 8), and a match that moves to the next one (take 10).
import type { ReactNode } from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame } from 'remotion';
import { Caption } from '../components/caption';
import { Sound } from '../components/sound';
import { Still } from '../components/still';
import type { TakeProps } from '../invitation';
import { COLORS, TEXT } from '../theme';
import { FPS } from '../timeline';

// The grid drawn in keyframes/08-calendar.png, in % of the picture.
const LEFT = 6.6;
const TOP = 30.9;
const DAY_WIDTH = (93.1 - LEFT) / 7;
const DAY_HEIGHT = (71.6 - TOP) / 5;

/** The league's six rounds, on consecutive days of one week. */
const ROUNDS = 6;
const WEEK = 2;

const dayCentre = (day: number) => ({
  left: `${LEFT + DAY_WIDTH * (day + 0.5)}%`,
  top: `${TOP + DAY_HEIGHT * (WEEK + 0.58)}%`,
});

/** `from` is the frame it is stamped at. */
function Seal({ day, from }: { day: number; from: number }) {
  const frame = useCurrentFrame() - from;
  if (frame < 0) return null;
  const pressed = spring({ frame, fps: FPS, config: { damping: 15, stiffness: 220 } });
  const scale = interpolate(pressed, [0, 1], [2.8, 1]);
  return (
    <Img
      src={staticFile('props/seal.png')}
      style={{
        position: 'absolute',
        ...dayCentre(day),
        width: 104,
        transform: `translate(-50%, -50%) scale(${scale})`,
        opacity: Math.min(1, frame / 3),
      }}
    />
  );
}

/** The page, with the rounds written on their days. */
function Page({ zoom, children }: { zoom: readonly [number, number]; children: ReactNode }) {
  return (
    <Still image="08-calendar" origin="50% 50%" zoom={zoom}>
      {Array.from({ length: ROUNDS }, (_, day) => (
        <div
          key={day}
          style={{
            ...TEXT,
            position: 'absolute',
            left: `${LEFT + DAY_WIDTH * day + 1}%`,
            top: `${TOP + DAY_HEIGHT * WEEK + 0.3}%`,
            fontSize: 34,
            color: COLORS.ink,
          }}
        >
          J{day + 1}
        </div>
      ))}
      {children}
    </Still>
  );
}

/** The frame each seal is stamped at. */
const STAMPS = Array.from({ length: ROUNDS }, (_, day) => 12 + day * 13);

/** How long a seal takes to land, in frames. */
const LANDS = 4;

export function Calendar({ media }: TakeProps) {
  const frame = useCurrentFrame();
  // Each stamp shakes the table a little, as it lands.
  const since = Math.min(...STAMPS.map((stamp) => frame - stamp - LANDS).filter((n) => n >= 0));
  const shake = Number.isFinite(since) ? 9 * Math.exp(-since / 2.5) * Math.cos(since * 2) : 0;
  return (
    <>
      <AbsoluteFill style={{ transform: `translateY(${shake}px) scale(1.01)` }}>
        <Page zoom={[1, 1.05]}>
          {STAMPS.map((from, day) => (
            <Seal key={day} day={day} from={from} />
          ))}
        </Page>
      </AbsoluteFill>
      {STAMPS.map((stamp) => (
        <Sound key={stamp} name="stamp" media={media} at={(stamp + LANDS) / FPS} volume={0.35} />
      ))}
      <Caption sub="Unos minutos">1 partida al día</Caption>
    </>
  );
}

/** The day that can't be. */
const MISSED = 3;
/** When its match moves, in seconds. */
const MOVES = 1.9;

export function NextDay() {
  const frame = useCurrentFrame() - MOVES * FPS;
  const moved = spring({ frame, fps: FPS, config: { damping: 18, stiffness: 60 } });
  const { top } = dayCentre(MISSED);
  const from = LEFT + DAY_WIDTH * (MISSED + 0.5);
  return (
    <>
      <Page zoom={[1.05, 1.1]}>
        {Array.from({ length: MISSED }, (_, day) => (
          <Seal key={day} day={day} from={-FPS} />
        ))}
        {/* The way it goes, dashed. */}
        <svg
          viewBox="0 0 100 60"
          style={{
            position: 'absolute',
            left: `${from}%`,
            top,
            width: `${DAY_WIDTH}%`,
            transform: 'translateY(-100%)',
            overflow: 'visible',
            opacity: Math.min(1, moved * 3),
          }}
        >
          <path
            d="M 0 25 Q 50 -75 100 25"
            fill="none"
            stroke={COLORS.wax}
            strokeWidth={5}
            strokeDasharray="11 9"
          />
        </svg>
        <Img
          src={staticFile('props/envelope-sealed.png')}
          style={{
            position: 'absolute',
            top,
            left: `${from + DAY_WIDTH * moved}%`,
            width: 128,
            transform: `translate(-50%, -50%) translateY(${-85 * Math.sin(Math.PI * Math.min(1, moved))}px)`,
          }}
        />
      </Page>
      <Caption until={MOVES}>¿Hoy no puedes?</Caption>
      <Caption size={100} from={MOVES}>
        Recupérala antes del cierre
      </Caption>
    </>
  );
}
