import source from './physics.ts?raw';
import { describe, expect, it } from 'vitest';
import {
  BALL,
  CAP,
  HEIGHT,
  MAX_SHOT,
  POST,
  POSTS,
  STEP_LIMIT,
  WIDTH,
  simulate,
  type Point,
  type Position,
} from './physics';
import { layout } from './formations';

const kickoff = () => layout(['balanced', 'balanced']);
import { checkReferences } from './reference';
import { examples } from './fixtures';
import golden from './golden.json';

const distance2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
function valid(p: Position) {
  const pieces = [...p.caps, p.ball];
  for (const [i, a] of pieces.entries()) {
    const r = i === 10 ? BALL : CAP;
    if (!Number.isInteger(a.x) || !Number.isInteger(a.y) || a.x < r || a.x > WIDTH - r)
      return false;
    const min = i === 10 && a.x > 200 && a.x < 400 ? 1 - BALL : r;
    if (a.y < min || a.y > HEIGHT - min) return false;
    if (POSTS.some((b) => distance2(a, b) < (r + POST) ** 2)) return false;
    for (let j = 0; j < i; j++) if (distance2(a, pieces[j]!) < (r + CAP) ** 2) return false;
  }
  return true;
}
describe('ADR 0022', () => {
  it('only uses reproducible arithmetic', () => {
    expect(source).not.toContain('**');
    for (const [, method] of source.matchAll(/Math\.(\w+)/g))
      expect(['sqrt', 'abs', 'min', 'max', 'floor', 'round']).toContain(method);
  });
  it('matches the recorded positions, steps, scorer and goal step', () => {
    const checks = checkReferences();
    expect(checks).toHaveLength(golden.length);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });
  it('stops at a goal, respects the line and gives replay the same final frame', () => {
    for (const { name, before, shot } of examples) {
      expect(valid(before), name).toBe(true);
      const frames: Position[] = [];
      const result = simulate(before, shot, undefined, (frame) => frames.push(frame));
      expect(frames).toHaveLength(result.steps);
      expect(frames.at(-1)).toEqual(result.end);
      if (name === 'goal') expect(result.goal).toBe(0);
      if (name === 'both posts') {
        for (const x of [200, 400])
          expect(frames.some(({ ball }) => distance2(ball, { x, y: 0 }) < 40 ** 2)).toBe(true);
      }
      if (name === 'on the line') expect(result.goal).toBeNull();
    }
    for (const y of [-18, -17.9, HEIGHT + 18]) {
      const before = kickoff();
      before.ball = { x: 300, y };
      const result = simulate(before, { seat: 0, cap: 2, dx: 50, dy: 0 });
      expect(result.goal).toBeNull();
      expect(valid(result.end)).toBe(true);
    }
  });
  it('keeps legal integer positions after long deterministic sequences', () => {
    let position = kickoff();
    let seed = 127;
    function next() {
      seed = (seed * 16807) % 2147483647;
      return seed;
    }
    for (let i = 0; i < 500; i++) {
      const dx = (next() % (MAX_SHOT * 2 + 1)) - MAX_SHOT;
      const dy = Math.floor(Math.sqrt(MAX_SHOT ** 2 - dx ** 2)) * (next() % 2 ? 1 : -1);
      const result = simulate(position, { seat: i % 2 ? 1 : 0, cap: next() % 5, dx, dy });
      expect(result.steps).toBeLessThanOrEqual(STEP_LIMIT);
      position = result.goal === null ? result.end : kickoff();
      expect(valid(position)).toBe(true);
    }
  });
});
