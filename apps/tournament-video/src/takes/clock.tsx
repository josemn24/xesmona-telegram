// Take 9: the round opens at 20:00 (an example), the players agree on 22:00, and the clock gets there.
import { Easing, interpolate, spring, useCurrentFrame } from 'remotion';
import { Caption } from '../components/caption';
import { Sound } from '../components/sound';
import { Still } from '../components/still';
import type { TakeProps } from '../video';
import { COLORS, TEXT } from '../theme';
import { FPS } from '../timeline';

/** Of the clock in keyframes/09-clock.png. */
export function Hand({ angle, length, width }: { angle: number; length: number; width: number }) {
  return (
    <div
      style={{
        position: 'absolute',
        // The centre of the dial in keyframes/09-clock.png.
        left: '49.1%',
        top: '31.9%',
        width,
        height: length,
        marginLeft: -width / 2,
        marginTop: -length,
        borderRadius: width,
        background: COLORS.ink,
        transformOrigin: '50% 100%',
        transform: `rotate(${angle}deg)`,
      }}
    />
  );
}

interface MessageProps {
  text: string;
  mine?: boolean;
  /** When it arrives, in seconds. */
  from: number;
  size?: number;
}

/** A message of a chat between two players. */
export function Message({ text, mine, from, size = 68 }: MessageProps) {
  const frame = useCurrentFrame() - from * FPS;
  if (frame < 0) return null;
  const shown = spring({ frame, fps: FPS, config: { damping: 16 } });
  return (
    <div
      style={{
        ...TEXT,
        alignSelf: mine ? 'flex-end' : 'flex-start',
        padding: '24px 44px 30px',
        fontSize: size,
        borderRadius: 44,
        [mine ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: 8,
        color: mine ? COLORS.cream : COLORS.ink,
        background: mine ? COLORS.wax : COLORS.cream,
        boxShadow: '0 12px 30px rgb(0 0 0 / 0.5)',
        transform: `scale(${shown})`,
        transformOrigin: mine ? '100% 100%' : '0 100%',
      }}
    >
      {text}
    </div>
  );
}

const ASKED = 3.3;
const AGREED = 4.4;

export function Clock({ plan, media }: TakeProps) {
  const frame = useCurrentFrame();
  const seconds = frame / FPS;
  // To the round's start, and once they agree, on to the time they choose.
  const minutes = interpolate(
    seconds,
    [0, 1.1, AGREED, AGREED + 1.3],
    [19.5 * 60, 20 * 60, 20 * 60, 22 * 60],
    { easing: Easing.inOut(Easing.ease), extrapolateRight: 'clamp' },
  );
  return (
    <>
      <Sound name="ticking" media={media} at={0} until={plan.seconds} volume={0.18} />
      <Still image="09-clock" origin="50% 32%" zoom={[1, 1.05]}>
        <Hand angle={minutes / 2} length={150} width={20} />
        <Hand angle={minutes * 6} length={215} width={12} />
      </Still>
      <Caption size={150} sub="Se abre la jornada" from={0.9} until={ASKED - 0.1}>
        20:00
      </Caption>
      <Caption size={94} from={ASKED - 0.1}>
        Vosotros elegís la hora
      </Caption>
      <div
        style={{
          position: 'absolute',
          inset: '1190px 90px auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        <Message text="¿A las 22:00?" from={ASKED} />
        <Message text="¡Hecho!" mine from={AGREED} />
      </div>
    </>
  );
}
