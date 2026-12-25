// The invitation: docs/tournament/video/script.md.
import type { ComponentType } from 'react';
import { Bracket, Clocks, Standings } from './takes/app';
import { Calendar, NextDay } from './takes/calendar';
import { Clock } from './takes/clock';
import { Games } from './takes/games';
import { Commitment, EmptyChair, Invite, Opening } from './takes/stills';
import { Ending, Trophy } from './takes/trophy';
import { TAKES, type TakeId } from './timeline';
import { Video, type TakeProps, type VideoProps } from './video';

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

export function Invitation(props: VideoProps) {
  return <Video {...props} script={TAKES} pictures={PICTURES} cuts={CUTS} />;
}
