import type { TurnState } from '@xesmona/games';
import type { Match } from './backend';
import type { Stage } from './stage';

export interface Scenario {
  /** The clip's file name. */
  id: string;
  match: Match;
  play(stage: Stage): Promise<void>;
  /** Whether the match ended up where the clip should: a missed tap or shot fails the recording. */
  reached(state: TurnState): boolean;
}
