// Plays the takes of a video in order, with their voice and the music.
import type { ComponentType } from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { FadeIn } from './components/fade-in';
import { Guide } from './components/guide';
import type { Media } from './media';
import { musicVolume } from './music';
import { COLORS } from './theme';
import { FPS, planVideo, type PlannedTake, type Take } from './timeline';

// A type, not an interface: Remotion asks for props that are plain records.
export type VideoProps = {
  /** Shows the take's number and the lines with no audio yet. */
  guide: boolean;
  media: Media;
};

export interface TakeProps {
  plan: PlannedTake;
  media: Media;
}

interface ScriptProps<Id extends string> extends VideoProps {
  script: readonly (Take & { id: Id })[];
  pictures: Record<Id, ComponentType<TakeProps>>;
  /** Takes that start with a clean cut; the rest fade in. */
  cuts: ReadonlySet<string>;
}

/** How long a take stays under the next one, which fades in over it. */
const OVERLAP = 8;

export function Video<Id extends string>(props: ScriptProps<Id>) {
  const { script, pictures, cuts, guide, media } = props;
  const { takes } = planVideo(media.voice, script);
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.night }}>
      {media.music && (
        <Audio
          src={staticFile(`sounds/${media.music}`)}
          volume={(frame) => musicVolume(takes, frame)}
        />
      )}
      {takes.map((plan, i) => {
        const Picture: ComponentType<TakeProps> = pictures[plan.take.id as Id];
        const overlap = i < takes.length - 1 ? OVERLAP : 0;
        return (
          <Sequence
            key={plan.take.id}
            name={`Take ${plan.take.id}`}
            from={plan.from}
            durationInFrames={plan.frames + overlap}
          >
            <FadeIn frames={i === 0 || cuts.has(plan.take.id) ? 0 : OVERLAP}>
              <Picture plan={plan} media={media} />
              {guide && <Guide plan={plan} />}
            </FadeIn>
            {plan.lines.map(
              ({ name, file, start }) =>
                file && (
                  <Sequence key={name} name={name} from={Math.round(start * FPS)}>
                    <Audio src={staticFile(`voice/${file}`)} />
                  </Sequence>
                ),
            )}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}
