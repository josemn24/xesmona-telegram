import { FORMATION_IDS, KEEPER } from '@xesmona/games/caps';
import { describe, expect, it } from 'vitest';
import { previewCaps } from './formations';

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
