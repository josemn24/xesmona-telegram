import type { ComponentType } from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { FadeIn } from './components/fade-in';
import { Guide } from './components/guide';
import type { Media } from './media';
import { musicVolume } from './music';
import { Bracket, Clocks, Standings } from './takes/app';
import { Calendar, NextDay } from './takes/calendar';
import { Clock } from './takes/clock';
import { Games } from './takes/games';
import { Commitment, EmptyChair, Invite, Opening } from './takes/stills';
import { Ending, Trophy } from './takes/trophy';
import { COLORS } from './theme';
import { FPS, planVideo, type PlannedTake, type TakeId } from './timeline';

// A type, not an interface: Remotion asks for props that are plain records.
export type InvitationProps = {
  /** Shows the take's number and the lines with no audio yet. */
  guide: boolean;
  media: Media;
};

export interface TakeProps {
  plan: PlannedTake;
  media: Media;
}

const PICTURES: Record<TakeId, ComponentType<TakeProps>> = {
  '1': Opening,
  '2': Trophy,
  '3': Games,
  '4': Standings,
  '5': Bracket,
  '6': Clocks,
  '7': Commitment,
  '8': Calendar,
  '9': Clock,
  '10': NextDay,
  '11': EmptyChair,
  '12': Invite,
  end: Ending,
};

/** Takes that start with a clean cut: the fast part, and the silence of the commitment. */
const CUTS: ReadonlySet<TakeId> = new Set(['3', '4', '5', '6', '7']);

/** How long a take stays under the next one, which fades in over it. */
const OVERLAP = 8;

export function Invitation({ guide, media }: InvitationProps) {
  const { takes } = planVideo(media.voice);
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.night }}>
      {media.music && (
        <Audio
          src={staticFile(`sounds/${media.music}`)}
          volume={(frame) => musicVolume(takes, frame)}
        />
      )}
      {takes.map((plan, i) => {
        const Picture = PICTURES[plan.take.id];
        const overlap = i < takes.length - 1 ? OVERLAP : 0;
        return (
          <Sequence
            key={plan.take.id}
            name={`Take ${plan.take.id}`}
            from={plan.from}
            durationInFrames={plan.frames + overlap}
          >
            <FadeIn frames={i === 0 || CUTS.has(plan.take.id) ? 0 : OVERLAP}>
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
