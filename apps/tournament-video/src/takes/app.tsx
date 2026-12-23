// The takes that are a recording with a text over it: 4, 5 and 6.
import type { ReactNode } from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame } from 'remotion';
import type { Look } from '../components/camera';
import { Caption } from '../components/caption';
import { Clip, fit } from '../components/clip';
import { Sound } from '../components/sound';
import { Still } from '../components/still';
import type { TakeProps } from '../invitation';
import type { ClipName, Media } from '../media';
import { COLORS } from '../theme';
import { FPS, type Crop } from '../timeline';

/** The site without its header, which the caption replaces. */
const SITE: Crop = { x: 10, y: 205, width: 1060, height: 1715 };
const CLOCKS: Crop = { x: 30, y: 30, width: 1020, height: 1090 };

interface RecordingProps {
  clip: ClipName;
  crop: Crop;
  media: Media;
  caption: string;
  captionSize?: number;
  camera?: readonly Look[];
  /** Drawn on the recording, in % of the crop. */
  children?: ReactNode;
}

function Recording(props: RecordingProps) {
  const { clip, crop, media, caption, captionSize = 100, camera, children } = props;
  return (
    <>
      <Still image="02-room" dim={0.65} />
      <Caption at="top" size={captionSize} from={0.1}>
        {caption}
      </Caption>
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingTop: 160 }}>
        <Clip
          clip={clip}
          crop={crop}
          until={media.clips[clip] ?? 1}
          camera={camera}
          {...fit(crop, 1000, 1500)}
        >
          {children}
        </Clip>
      </AbsoluteFill>
    </>
  );
}

/** The line between the 8th and the 9th, in % of the crop. */
const CUT = 54.4;
/** When the table stops moving: the last round is in. */
const LEAGUE_OVER = 4.5;

/** The whole table first, then the places that decide who goes through. */
export function Standings({ media }: TakeProps) {
  const seconds = useCurrentFrame() / FPS;
  const out = interpolate(seconds, [LEAGUE_OVER, LEAGUE_OVER + 0.5], [0, 0.72], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <Recording
      clip="standings"
      crop={SITE}
      media={media}
      caption="Liga · 6 jornadas"
      camera={[
        { at: 1.4, zoom: 1, x: 0, y: CUT / 100 },
        { at: 2.8, zoom: 1.73, x: 0, y: CUT / 100 },
      ]}
    >
      <div
        style={{
          position: 'absolute',
          inset: `${CUT}% 0 0`,
          background: `rgb(8 6 4 / ${out})`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: `${CUT}%`,
          left: '2%',
          right: '2%',
          height: 6,
          marginTop: -3,
          background: COLORS.gold,
        }}
      />
    </Recording>
  );
}

/** When the final is decided in the recording. */
const CHAMPION = 4.5;

/** Follows the ties as they are decided, down to the champion. */
export function Bracket({ media }: TakeProps) {
  const frame = useCurrentFrame() - CHAMPION * FPS;
  const cup = spring({ frame, fps: FPS, config: { damping: 11 } });
  return (
    <Recording
      clip="bracket"
      crop={SITE}
      media={media}
      caption="Pasan los 8 mejores"
      camera={[
        { at: 0.6, zoom: 1.5, x: 0, y: 0.33 },
        { at: 1.7, zoom: 1.5, x: 0, y: 0.6 },
        { at: 2.4, zoom: 1.5, x: 0, y: 0.45 },
        { at: 3.4, zoom: 1.5, x: 0, y: 0.6 },
        { at: 4.3, zoom: 1.9, x: 0, y: 0.83 },
      ]}
    >
      <Img
        src={staticFile('props/trophy.png')}
        style={{
          position: 'absolute',
          left: '26%',
          top: '78.5%',
          width: '14%',
          transform: `scale(${cup})`,
        }}
      />
    </Recording>
  );
}

/** The ticking, twice a second, stops dead with the take: the next one is silent. */
export function Clocks({ plan, media }: TakeProps) {
  return (
    <>
      <Sound name="ticking" media={media} at={0} until={plan.seconds} volume={0.35} />
      <Sound name="ticking" media={media} at={0.5} until={plan.seconds} volume={0.35} />
      <Recording
        clip="clocks"
        crop={CLOCKS}
        media={media}
        caption="Si te duermes, lo pagas"
        captionSize={90}
      />
    </>
  );
}
