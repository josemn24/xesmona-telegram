import {
  applyMove,
  radiusAt,
  type Caps,
  type LastShot,
  type Point,
  type State,
} from '@xesmona/games/cap-sumo';
import { describe, expect, it } from 'vitest';
import { fallMs, replay, sample, shrinkMs } from './replay';

const board = (mine: Point[], theirs: Point[]): Caps => [
  ...Array.from({ length: 4 }, (_, i) => mine[i] ?? null),
  ...Array.from({ length: 4 }, (_, i) => theirs[i] ?? null),
];
/** Seat 0's first cap shoots to the right. */
function shoot(caps: Caps, shots: number, dx = 1000) {
  const before: State = { caps, shots, turn: 0, last: null };
  const result = applyMove(before, 0, { cap: 0, dx, dy: 0 });
  if (!result.ok) throw new Error(result.reason);
  const { state } = result;
  return { state, run: replay(state.last as LastShot, shots) };
}
const centre = { x: 300, y: 300 };
const push = board([{ x: 480, y: 300 }], [{ x: 570, y: 300 }, centre]);
const outside = board(
  [centre],
  [
    { x: 300, y: 20 },
    { x: 300, y: 200 },
  ],
);

describe('the replay of a shot', () => {
  it.each([
    ['a fall', push, 0],
    ['the platform shrinking', board([centre], [{ x: 300, y: 200 }]), 5],
    ['a cap that falls with the platform', outside, 5],
    ['both', push, 5],
  ] as const)('starts at the caps before it and ends at the saved state, with %s', (_, caps, n) => {
    const { state, run } = shoot(caps, n);
    expect(sample(run, 0)).toEqual({ caps, radius: radiusAt(n), falling: [], done: false });
    expect(sample(run, run.duration - 1).done).toBe(false);
    expect(sample(run, run.duration)).toEqual({
      caps: state.caps,
      radius: radiusAt(n + 1),
      falling: [],
      done: true,
    });
  });

  it('drops a cap from where it left, still moving outwards, while the rest go on', () => {
    const { run } = shoot(push, 0);
    const [fall] = run.falls;
    expect(fall!.index).toBe(4);
    expect(sample(run, fall!.at - 1).caps[4]).not.toBeNull();
    const start = sample(run, fall!.at),
      half = sample(run, fall!.at + fallMs / 2);
    expect(start.caps[4]).toBeNull();
    expect(start.falling).toEqual([{ index: 4, ...fall!.from, progress: 0 }]);
    expect(half.falling[0]!.progress).toBeCloseTo(0.5);
    expect(half.falling[0]!.x).toBeGreaterThan(fall!.from.x);
    expect(half.caps[0]!.x).toBeGreaterThan(start.caps[0]!.x);
    expect(sample(run, fall!.at + fallMs).falling).toEqual([]);
  });

  it('shrinks only once the caps are still, and then drops the ones left outside', () => {
    const { run } = shoot(outside, 5, 200);
    expect(run.shrunkMs - run.slidMs).toBe(shrinkMs);
    expect(sample(run, run.slidMs).radius).toBe(300);
    expect(sample(run, run.slidMs + shrinkMs / 2).radius).toBe(280);
    expect(sample(run, run.shrunkMs - 1).caps[4]).toEqual({ x: 300, y: 20 });
    expect(sample(run, run.shrunkMs).falling.map((f) => f.index)).toEqual([4]);
  });
});
