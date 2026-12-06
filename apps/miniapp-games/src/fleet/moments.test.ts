import type { FleetView, ShotView } from '@xesmona/games/fleet';
import { describe, expect, it } from 'vitest';
import { FLEET_FEEDBACK } from './moments';

const { moment, inSetup } = FLEET_FEEDBACK;

function firing(shots: [ShotView[], ShotView[]], ready: [boolean, boolean] = [true, true]) {
  return { turn: 0, starting: 0, ready, fleets: [[], []], shots } satisfies FleetView;
}

const MISS: ShotView = { cell: 56, result: 'miss' };
const HIT: ShotView = { cell: 7, result: 'hit' };
const SUNK: ShotView = { cell: 15, result: 'sunk' };

describe('Sink the Fleet moments', () => {
  const start = firing([[], []]);

  it('stays quiet for a miss', () => {
    expect(moment?.(start, firing([[MISS], []]))).toBeNull();
  });

  it('buzzes medium for a hit and heavy for a sunk ship, on either grid', () => {
    expect(moment?.(start, firing([[HIT], []]))).toBe('medium');
    expect(moment?.(start, firing([[], [HIT]]))).toBe('medium');
    expect(moment?.(start, firing([[], [SUNK]]))).toBe('heavy');
  });

  it("feels a bot's run by its biggest shot", () => {
    const before = firing([[MISS], []]);
    expect(
      moment?.(
        before,
        firing([
          [MISS, MISS],
          [HIT, SUNK, MISS],
        ]),
      ),
    ).toBe('heavy');
  });

  it('only counts the shots that arrived', () => {
    expect(moment?.(firing([[SUNK], []]), firing([[SUNK, MISS], []]))).toBeNull();
  });

  it('stays quiet when a new round clears the shots', () => {
    expect(moment?.(firing([[HIT, SUNK], [HIT]]), start)).toBeNull();
  });

  it('is in setup until both fleets are placed', () => {
    expect(inSetup?.(firing([[], []], [true, false]))).toBe(true);
    expect(inSetup?.(firing([[], []], [false, false]))).toBe(true);
    expect(inSetup?.(start)).toBe(false);
  });
});
