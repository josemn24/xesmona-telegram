import type { ComponentProps } from 'react';
import { AbsoluteFill } from 'remotion';
import type { Media } from '../media';
import { Caption } from './caption';
import { Clip, fit } from './clip';
import { Still } from './still';

type FramedProps = Omit<ComponentProps<typeof Clip>, 'width' | 'height'>;

/** Part of a recording, as big as it fits under the caption. */
export function Framed(props: FramedProps) {
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingTop: 160 }}>
      <Clip {...props} {...fit(props.crop, 1000, 1500)} />
    </AbsoluteFill>
  );
}

interface RecordingProps extends Omit<FramedProps, 'until'> {
  media: Media;
  caption: string;
  captionSize?: number;
  /** A smaller line under the caption. */
  sub?: string;
  /** To its end, by default. */
  until?: number;
}

/** Part of a recording with a text over it, in the dark room. */
export function Recording(props: RecordingProps) {
  const { media, caption, captionSize = 100, sub, until, ...clip } = props;
  return (
    <>
      <Still image="02-room" dim={0.65} />
      <Caption at="top" size={captionSize} sub={sub} from={0.1}>
        {caption}
      </Caption>
      <Framed {...clip} until={until ?? media.clips[clip.clip] ?? 1} />
    </>
  );
}
