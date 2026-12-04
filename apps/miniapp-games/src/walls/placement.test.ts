import { anchor, initialState, type State } from '@xesmona/games/walls';
import { describe, expect, it } from 'vitest';
import { MOVE_ERRORS, OFF_BOARD, dropResult } from './placement';

const position = (fields: Partial<State> = {}): State => ({ ...initialState(0), ...fields });

describe('dropping a wall', () => {
  const centre = anchor(4, 4);

  it('places a legal wall', () => {
    expect(dropResult(initialState(0), 0, 'v', centre)).toEqual({
      place: { kind: 'wall', orientation: 'v', at: centre },
    });
  });

  it('says why an illegal wall is refused', () => {
    const walled = position({ walls: { h: [centre], v: [] } });
    expect(dropResult(walled, 0, 'h', centre + 1)).toEqual({ notice: MOVE_ERRORS.wall_overlaps });
    expect(dropResult(walled, 0, 'v', centre)).toEqual({ notice: MOVE_ERRORS.wall_overlaps });

    // Seat 1 in the top-left corner with a wall under squares 0 and 1.
    const corner = position({ pawns: [76, 0], walls: { h: [anchor(0, 0)], v: [] } });
    expect(dropResult(corner, 0, 'v', anchor(0, 1))).toEqual({
      notice: MOVE_ERRORS.wall_blocks_path,
    });

    const none = position({ wallsLeft: [0, 10] });
    expect(dropResult(none, 0, 'h', centre)).toEqual({ notice: MOVE_ERRORS.no_walls_left });
  });

  it('cancels a drop off the board', () => {
    expect(dropResult(initialState(0), 0, 'h', null)).toEqual({ notice: OFF_BOARD });
  });
});
