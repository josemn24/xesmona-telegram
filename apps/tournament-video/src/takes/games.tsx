// Take 3: six seals break, the decisive moment of each game, and the six together.
import { AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Caption } from '../components/caption';
import { Clip, fit } from '../components/clip';
import { Still } from '../components/still';
import { Sound } from '../components/sound';
import type { TakeProps } from '../invitation';
import { RIBBON } from '../components/ribbon';
import { COLORS, DISPLAY } from '../theme';
import { FPS, GAME_SHOTS, SEALS_SECONDS } from '../timeline';

const frames = (seconds: number) => Math.round(seconds * FPS);

const GRID = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, auto)',
  placeContent: 'center',
  placeItems: 'center',
  gap: 36,
} as const;

function Envelopes() {
  const open = useCurrentFrame() >= frames(SEALS_SECONDS / 2);
  return (
    <AbsoluteFill style={{ ...GRID, alignItems: 'end' }}>
      {GAME_SHOTS.map(({ clip }) => (
        <Img
          key={clip}
          src={staticFile(open ? 'props/envelope-open.png' : 'props/envelope-sealed.png')}
          style={{ width: 460 }}
        />
      ))}
    </AbsoluteFill>
  );
}

export function Games({ media }: TakeProps) {
  const starts: number[] = [];
  let start = SEALS_SECONDS;
  for (const { seconds } of GAME_SHOTS) {
    starts.push(start);
    start += seconds;
  }
  return (
    <>
      <Still image="02-room" dim={0.65} />
      <Sound name="seal-break" media={media} at={SEALS_SECONDS / 2} volume={0.5} />
      <Sequence name="Seals" durationInFrames={frames(SEALS_SECONDS)}>
        <Envelopes />
      </Sequence>
      {GAME_SHOTS.map(({ clip, name, from, seconds, crop }, i) => (
        <Sequence
          key={clip}
          name={clip}
          from={frames(starts[i]!)}
          durationInFrames={frames(starts[i]! + seconds) - frames(starts[i]!)}
        >
          <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
            <Clip
              clip={clip}
              crop={crop}
              from={from}
              until={from + seconds}
              {...fit(crop, 1000, 1560)}
            />
            <div
              style={{
                ...DISPLAY,
                ...RIBBON,
                position: 'relative',
                marginTop: -50,
                fontSize: 84,
                color: COLORS.cream,
              }}
            >
              {name}
            </div>
          </AbsoluteFill>
        </Sequence>
      ))}
      <Sequence name="Grid" from={frames(start)}>
        <AbsoluteFill style={{ ...GRID, paddingBottom: 330 }}>
          {GAME_SHOTS.map(({ clip, from, seconds, crop }) => (
            <Clip
              key={clip}
              clip={clip}
              crop={crop}
              from={from}
              until={from + seconds}
              still
              {...fit(crop, 440, 440)}
            />
          ))}
        </AbsoluteFill>
        <Caption size={88} from={0}>
          6 juegos · En Telegram
        </Caption>
      </Sequence>
    </>
  );
}
