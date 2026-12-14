// The formation setup's own rules for the screen (ADR 0023): what each card says and draws, and
// the choice remembered on the device. Pure, so it is tested without a DOM.
import {
  DEFAULT_FORMATION,
  FORMATION_IDS,
  team,
  type FormationId,
  type Point,
} from '@xesmona/games/caps';

/** Each card's name, shape and one line about its strengths, in `FORMATION_IDS` order. */
export const FORMATION_TEXT: Record<FormationId, { name: string; shape: string; line: string }> = {
  balanced: {
    name: 'Balanced',
    shape: '1–2–2',
    line: 'Two at the back, two up front. Solid default.',
  },
  attacking: { name: 'Attacking', shape: '1–1–3', line: 'Three forwards to press high.' },
  defensive: {
    name: 'Defensive',
    shape: '1–3–1',
    line: 'A wall of three to protect the goal.',
  },
  diamond: { name: 'Diamond', shape: '1–1–2–1', line: 'Wide wings, one back, one striker.' },
};

/** A formation's five caps as seat 0 lines up, with no kick-off variation: what its card draws. */
export function previewCaps(id: FormationId): Point[] {
  return team(id, [0, 0, 0, 0]);
}

/** The part of `Storage` the last choice needs, so tests pass their own. */
export type FormationStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const FORMATION_KEY = 'xesmona.caps.formation';

const isFormation = (value: unknown): value is FormationId =>
  (FORMATION_IDS as readonly unknown[]).includes(value);

/**
 * The formation to preselect: the last one confirmed on this device, or the default. Never
 * throws: a webview without storage, or one that refuses it, gets the default.
 */
export function lastFormation(storage: FormationStorage | undefined): FormationId {
  try {
    const stored = storage?.getItem(FORMATION_KEY);
    return isFormation(stored) ? stored : DEFAULT_FORMATION;
  } catch {
    return DEFAULT_FORMATION;
  }
}

/** Remembers a confirmed formation. A storage that refuses it (full, private mode) is ignored. */
export function rememberFormation(storage: FormationStorage | undefined, id: FormationId): void {
  try {
    storage?.setItem(FORMATION_KEY, id);
  } catch {
    // The next match preselects the default instead.
  }
}

/** The browser's storage, if this webview has one. */
export function deviceStorage(): FormationStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
