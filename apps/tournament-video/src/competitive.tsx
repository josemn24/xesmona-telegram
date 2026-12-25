// The competitive mode video: docs/tournament/video/competitive/script.md.
import type { ComponentType } from 'react';
import { COMPETITIVE_TAKES, type CompetitiveTakeId } from './competitive-script';
import {
  Activate,
  Agreed,
  Casual,
  Command,
  GetReady,
  Join,
  Live,
  Order,
  Question,
  Why,
} from './takes/competitive';
import { Video, type TakeProps, type VideoProps } from './video';

const PICTURES: Record<CompetitiveTakeId, ComponentType<TakeProps>> = {
  '1': Question,
  '2': Casual,
  '3': Live,
  '4': Why,
  '5': Command,
  '6': Activate,
  '7': Join,
  '8': GetReady,
  '9': Agreed,
  '10': Order,
};

/** The steps follow each other with clean cuts. */
const CUTS: ReadonlySet<CompetitiveTakeId> = new Set(['3', '6', '7', '8']);

export function Competitive(props: VideoProps) {
  return <Video {...props} script={COMPETITIVE_TAKES} pictures={PICTURES} cuts={CUTS} />;
}
