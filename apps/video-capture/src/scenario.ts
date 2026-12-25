import type { TurnState } from '@xesmona/games';
import type { Match } from './backend';
import type { GameStage, Stage } from './stage';

/** A clip of a match in the Mini App. */
export interface Scenario {
  /** The clip's file name. */
  id: string;
  match: Match;
  play(stage: GameStage): Promise<void>;
  /**
   * Whether the match ended up where the clip should: a missed tap or shot fails the recording.
   * `flagged` says it ended because a player ran out of time, and `started` that its clocks are
   * set, after the lobby.
   */
  reached(state: TurnState, flagged?: boolean, started?: boolean): boolean;
}

/** A clip of the tournament site's table or bracket (`site/`). */
export interface SiteScenario {
  id: string;
  /** What the page shows at first. */
  start: 'table' | 'bracket';
  play(stage: Stage): Promise<void>;
}
