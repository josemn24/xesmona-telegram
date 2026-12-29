// Cap Golf's match on screen. One save can bring several shots, because a player goes on alone once
// the other has finished the hole (ADR 0015): they are played one by one.
import type { GameSnapshot } from '@xesmona/games/api';
import { applyMove, initialState, type PlayedShot, type State } from '@xesmona/games/cap-golf';
import { sameCaps, shotPlayback } from '../slingshot/playback';

export type Snapshot = GameSnapshot<State>;

export const { open, enter, playback } = shotPlayback<State, PlayedShot>({
  last: (state) => state.recent.at(-1) ?? null,
  beforeFirst: (state) => initialState(state.starting),
  between: (from, to) => {
    const missing = to.shots - from.shots;
    if (missing > to.recent.length) return null;
    const steps: { shot: PlayedShot; state: State }[] = [];
    let state = from;
    // Only the shots are saved: the engine gives the boards between them.
    for (const shot of to.recent.slice(-missing)) {
      if (shot.hole !== state.hole || !sameCaps(shot.before, state.caps)) return null;
      const result = applyMove(state, shot.seat, shot);
      if (!result.ok) return null;
      state = result.state;
      steps.push({ shot, state });
    }
    return steps;
  },
});
