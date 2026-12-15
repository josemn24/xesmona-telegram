import { describe, expect, it } from 'vitest';
import { isDragPointer, reduceDrag } from './drag';

interface TestDrag {
  pointerId: number;
  at: number | null;
}

const drag = (pointerId: number, at: number | null = null): TestDrag => ({ pointerId, at });

describe('a wall drag', () => {
  it('follows and ends with its own pointer only', () => {
    let current = reduceDrag<TestDrag>(null, { type: 'down', drag: drag(1) });
    current = reduceDrag(current, { type: 'move', pointerId: 1, changes: { at: 25 } });
    expect(current).toEqual(drag(1, 25));

    expect(reduceDrag(current, { type: 'move', pointerId: 2, changes: { at: 9 } })).toBe(current);
    expect(reduceDrag(current, { type: 'end', pointerId: 2 })).toBe(current);
    expect(reduceDrag(current, { type: 'end', pointerId: 1 })).toBeNull();
  });

  it('is replaced by a new press when its end was lost', () => {
    // The first touch's pointerup never arrived; iOS gives the next touch a new pointerId.
    const stale = drag(1, 25);
    const fresh = reduceDrag(stale, { type: 'down', drag: drag(7) });
    expect(fresh).toEqual(drag(7));
    expect(isDragPointer(fresh, 7)).toBe(true);

    // The old pointer's late lostpointercapture doesn't end the new drag.
    expect(reduceDrag(fresh, { type: 'end', pointerId: 1 })).toBe(fresh);
    const moved = reduceDrag(fresh, { type: 'move', pointerId: 7, changes: { at: 25 } });
    expect(reduceDrag(moved, { type: 'end', pointerId: 7 })).toBeNull();
  });

  it('is dropped when the tray is disabled', () => {
    expect(reduceDrag(drag(1, 25), { type: 'disable' })).toBeNull();
  });
});
