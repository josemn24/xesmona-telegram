// The formation setup's own rules for the screen (ADR 0023): what each card draws. Pure, so it is
// tested without a DOM.
import { team, type FormationId, type Point } from '@xesmona/games/caps';

/** A formation's five caps as seat 0 lines up, with no kick-off variation: what its card draws. */
export function previewCaps(id: FormationId): Point[] {
  return team(id, [0, 0, 0, 0]);
}
