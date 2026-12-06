import type { Seat } from '@xesmona/games';
import { initialState, type State } from '@xesmona/games/dots-and-boxes';
import { describe, expect, it } from 'vitest';
import { DOTS_AND_BOXES_FEEDBACK } from './moments';

const { moment } = DOTS_AND_BOXES_FEEDBACK;

/** A board where `owners` lists the closed boxes and who closed them. */
function closing(owners: Record<number, Seat>): State {
  const state = initialState(0);
  return { ...state, boxes: state.boxes.map((_, box) => owners[box] ?? null) };
}

describe('Dots and boxes moments', () => {
  it('buzzes when a box closes, by either player', () => {
    expect(moment?.(closing({}), closing({ 0: 0 }))).toBe('medium');
    expect(moment?.(closing({ 0: 0 }), closing({ 0: 0, 5: 1 }))).toBe('medium');
  });

  it('buzzes once for a line that closes two boxes, or a run', () => {
    expect(moment?.(closing({}), closing({ 0: 1, 1: 1, 4: 1 }))).toBe('medium');
  });

  it('stays quiet for a line that closes nothing, and for a reset board', () => {
    expect(moment?.(closing({ 0: 0 }), closing({ 0: 0 }))).toBeNull();
    expect(moment?.(closing({ 0: 0, 1: 1 }), closing({}))).toBeNull();
  });
});
