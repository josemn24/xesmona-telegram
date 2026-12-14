import { FORMATION_IDS, KEEPER } from '@xesmona/games/caps';
import { describe, expect, it } from 'vitest';
import {
  FORMATION_KEY,
  FORMATION_TEXT,
  lastFormation,
  previewCaps,
  rememberFormation,
  type FormationStorage,
} from './formations';

function memory(initial: Record<string, string> = {}): FormationStorage & {
  items: Record<string, string>;
} {
  const items = { ...initial };
  return {
    items,
    getItem: (key) => items[key] ?? null,
    setItem: (key, value) => {
      items[key] = value;
    },
  };
}

const broken: FormationStorage = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

describe('previewCaps', () => {
  it("draws ADR 0023's coordinates for seat 0, keeper first", () => {
    expect(previewCaps('balanced')).toEqual([
      KEEPER,
      { x: 220, y: 880 },
      { x: 380, y: 880 },
      { x: 175, y: 660 },
      { x: 425, y: 660 },
    ]);
    expect(previewCaps('diamond')).toEqual([
      KEEPER,
      { x: 300, y: 820 },
      { x: 135, y: 720 },
      { x: 465, y: 720 },
      { x: 300, y: 650 },
    ]);
  });

  it("keeps every formation's five caps in the own half", () => {
    for (const id of FORMATION_IDS) {
      const caps = previewCaps(id);
      expect(caps).toHaveLength(5);
      for (const { x, y } of caps) {
        expect(y).toBeGreaterThan(500);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(600);
      }
    }
  });
});

describe('FORMATION_TEXT', () => {
  it("has every offered formation, with the ADR's names and shapes", () => {
    expect(Object.keys(FORMATION_TEXT)).toEqual([...FORMATION_IDS]);
    expect(FORMATION_IDS.map((id) => FORMATION_TEXT[id].shape)).toEqual([
      '1–2–2',
      '1–1–3',
      '1–3–1',
      '1–1–2–1',
    ]);
  });
});

describe('the last choice', () => {
  it('is Balanced the first time, and for anything stored that is not offered', () => {
    expect(lastFormation(memory())).toBe('balanced');
    expect(lastFormation(undefined)).toBe('balanced');
    for (const value of ['f3', 'Diamond', '', '{}']) {
      expect(lastFormation(memory({ [FORMATION_KEY]: value }))).toBe('balanced');
    }
  });

  it('comes back once remembered', () => {
    const storage = memory();
    rememberFormation(storage, 'diamond');
    expect(storage.items[FORMATION_KEY]).toBe('diamond');
    expect(lastFormation(storage)).toBe('diamond');
  });

  it('treats a storage that throws as empty', () => {
    expect(() => rememberFormation(broken, 'attacking')).not.toThrow();
    expect(lastFormation(broken)).toBe('balanced');
  });
});
