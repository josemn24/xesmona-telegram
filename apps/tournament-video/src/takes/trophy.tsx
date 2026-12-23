// The seal breaks and the trophy appears (take 2), and the trophy with the call to action (end).
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame } from 'remotion';
import { Caption } from '../components/caption';
import { Sound } from '../components/sound';
import { Still } from '../components/still';
import { RIBBON } from '../components/ribbon';
import type { TakeProps } from '../invitation';
import { DISPLAY, TEXT } from '../theme';
import { FPS } from '../timeline';

/** When the seal breaks, in frames. */
const BREAK = 24;

function Cup({ from = 0 }: { from?: number }) {
  const frame = useCurrentFrame() - from;
  if (frame < 0) return null;
  const shine = interpolate(frame, [24, 52], [130, -30], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const mask = `url(${staticFile('props/trophy.png')}) 0 0 / 100% 100%`;
  const grown = spring({ frame, fps: FPS, config: { damping: 14 } });
  return (
    <>
      <AbsoluteFill
        style={{
          opacity: Math.min(1, frame / 10),
          background: 'radial-gradient(circle at 50% 40%, #ffb84d99, transparent 55%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 110,
          top: 440,
          width: 860,
          transform: `scale(${interpolate(grown, [0, 1], [0.4, 1])})`,
          filter: 'drop-shadow(0 30px 40px rgb(0 0 0 / 0.6))',
        }}
      >
        <Img src={staticFile('props/trophy.png')} style={{ display: 'block', width: '100%' }} />
        {/* A gleam that crosses the metal once. */}
        <AbsoluteFill
          style={{
            mask,
            background:
              'linear-gradient(110deg, transparent 42%, rgb(255 250 225 / 0.85) 50%, transparent 58%)',
            backgroundSize: '300% 100%',
            backgroundPosition: `${shine}% 0`,
          }}
        />
      </div>
    </>
  );
}

function BreakingSeal() {
  const frame = useCurrentFrame();
  const broken = frame >= BREAK;
  const pressed = interpolate(frame, [0, BREAK], [1, 1.15], { extrapolateRight: 'clamp' });
  const gone = interpolate(frame, [BREAK, BREAK + 12], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', opacity: gone }}>
      <Img
        src={staticFile(broken ? 'props/seal-broken.png' : 'props/seal.png')}
        style={{ width: 460, transform: `scale(${pressed * (2 - gone)})` }}
      />
    </AbsoluteFill>
  );
}

export function Trophy({ media }: TakeProps) {
  return (
    <>
      <Sound name="seal-break" media={media} at={BREAK / FPS} volume={0.5} />
      <Still image="02-room" dim={0.6} />
      <Cup from={BREAK} />
      <BreakingSeal />
      <Caption size={190} from={1.3}>
        Xes Games
        <div style={{ fontSize: 92 }}>Christmas Edition</div>
      </Caption>
    </>
  );
}

/** When the call to action lands, with the sound of a seal, in seconds. */
const CALL = 0.5;

export function Ending({ media }: TakeProps) {
  return (
    <>
      <Sound name="stamp" media={media} at={CALL} volume={0.6} />
      <Still image="02-room" dim={0.6} />
      <Cup />
      <Caption size={170} from={CALL}>
        <div style={{ ...TEXT, fontSize: 64, textTransform: 'none' }}>Responde:</div>
        <div style={{ ...DISPLAY, ...RIBBON, marginTop: 24 }}>Me apunto</div>
      </Caption>
    </>
  );
}
