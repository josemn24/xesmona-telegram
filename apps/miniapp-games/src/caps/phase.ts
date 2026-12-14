// What the Cap Football screen shows around the formation setup (ADR 0023): which view of the
// setup, and the footer's hint once the pieces are on the pitch. Pure, so it is tested without a
// DOM.
import { other, type Outcome } from '@xesmona/games';
import type { GameSnapshot } from '@xesmona/games/api';
import {
  FORMATION_IDS,
  KICKOFF_MAX_SHOT,
  MAX_SHOT,
  isSetup,
  maxShot,
  type CapsView,
  type FormationId,
} from '@xesmona/games/caps';
import { playerName } from '../games/status';
import { FORMATION_TEXT } from './formations';

export type CapsSnapshot = GameSnapshot<CapsView>;

/**
 * The setup's view for this viewer: `choose` until they confirm, then `waiting` for the other
 * player; `watching` for a spectator; null once both formations are in.
 */
export function setupPhase(snapshot: CapsSnapshot): 'choose' | 'waiting' | 'watching' | null {
  if (snapshot.status !== 'playing' || !isSetup(snapshot.state)) return null;
  const me = snapshot.you;
  if (me === null) return 'watching';
  return snapshot.state.formations[me] === null ? 'choose' : 'waiting';
}

export const kickoffHint = `Kick-off · ${(100 * KICKOFF_MAX_SHOT) / MAX_SHOT}% max power`;

const offered = (id: unknown): id is FormationId =>
  (FORMATION_IDS as readonly unknown[]).includes(id);

/**
 * The footer's hint, or null. `ready` is the viewer's turn with nothing in play. Until the round's
 * first shot it names the opponent's formation, revealed at the kick-off; matches started before
 * formations (F3) have nothing to reveal.
 */
export function footerHint(
  snapshot: CapsSnapshot,
  outcome: Outcome,
  ready: boolean,
): string | null {
  const state = snapshot.state;
  if (outcome || isSetup(state)) return null;
  const kickoff = maxShot(state) === KICKOFF_MAX_SHOT;
  if (state.shots === 0 && snapshot.you !== null) {
    const rival = other(snapshot.you);
    const formation = state.formations?.[rival];
    if (offered(formation)) {
      const name = playerName(snapshot, rival);
      const shape = FORMATION_TEXT[formation].name;
      // Without the name beside the power limit: the same length for any opponent, so it fits
      // beside the status on a phone.
      return ready
        ? `vs ${shape} · ${(100 * KICKOFF_MAX_SHOT) / MAX_SHOT}% max power`
        : `${name} plays ${shape}`;
    }
  }
  if (!ready) return 'First to 2 goals';
  if (kickoff) return kickoffHint;
  return state.shots < 2 ? 'Pull back a cap and release' : null;
}
