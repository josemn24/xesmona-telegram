import { describe, expect, it } from 'vitest';
import {
  BALL,
  DEFAULTS,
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
import { inexactArithmetic } from './arithmetic';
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
    const min = i === 10 && a.x > 200 && a.x < 400 ? 0 : r;
    if (a.y < min || a.y > HEIGHT - min) return false;
    if (POSTS.some((b) => distance2(a, b) < (r + POST) ** 2)) return false;
    for (let j = 0; j < i; j++) if (distance2(a, pieces[j]!) < (r + CAP) ** 2) return false;
  }
  return true;
}
describe('ADR 0022', () => {
  it('extends the slow roll without changing the initial strike or the caps', () => {
    const { before, shot } = examples.find((e) => e.name === 'head on')!;
    const original: Position[] = [],
      rolling: Position[] = [];
    const a = simulate(before, shot, { ...DEFAULTS, ballEndBrake: 0.045 }, (p) => original.push(p));
    const b = simulate(before, shot, DEFAULTS, (p) => rolling.push(p));
    expect(rolling.slice(0, 60)).toEqual(original.slice(0, 60));
    expect(b.end.caps).toEqual(a.end.caps);
    expect(b.steps - a.steps).toBeGreaterThan(12);
    expect(b.steps - a.steps).toBeLessThan(30);
    expect(a.end.ball.y - b.end.ball.y).toBeGreaterThan(0);
    expect(a.end.ball.y - b.end.ball.y).toBeLessThan(BALL);
  });
  it('only uses reproducible arithmetic, wherever the code is', () => {
    const sources = import.meta.glob('../**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    const { files, problems } = inexactArithmetic('./physics.ts', sources);
    expect(files).toContain('./physics.ts');
    expect(problems).toEqual([]);
  });
  it('finds inexact arithmetic in the files the physics imports', () => {
    const sources = {
      './physics.ts':
        "import type { Seat } from '../engine';\nimport {\n  collide,\n} from '../discs/collide';\n" +
        '/** Math.cos in a comment is fine. */\nexport const root = Math.sqrt(2);',
      '../discs/collide.ts':
        "export * from './angles';\nexport const collide = (n: number) => n ** 2;",
      '../discs/angles.ts': "import 'some-library';\nconst { sin } = Math;\nMath.hypot(1, sin(1));",
      '../engine.ts': 'export const any = Math.random();',
    };
    expect(inexactArithmetic('./physics.ts', sources)).toEqual({
      files: ['./physics.ts', '../discs/collide.ts', '../discs/angles.ts'],
      problems: [
        '../discs/collide.ts: **',
        '../discs/angles.ts: Math',
        '../discs/angles.ts: Math.hypot',
        '../discs/angles.ts: imports some-library',
      ],
    });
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
    for (const y of [0, 0.1, HEIGHT - 0.1, HEIGHT]) {
      const before = kickoff();
      before.ball = { x: 300, y };
      const result = simulate(before, { seat: 0, cap: 2, dx: 50, dy: 0 });
      expect(result.goal).toBeNull();
      expect(valid(result.end)).toBe(true);
    }
  });
  it('counts a goal when the centre of the ball crosses either line', () => {
    for (const [y, goal] of [
      [-0.1, 0],
      [HEIGHT + 0.1, 1],
    ] as const) {
      const before = { ...kickoff(), ball: { x: 300, y } };
      expect(simulate(before, { seat: 0, cap: 2, dx: 50, dy: 0 }).goal).toBe(goal);
    }
  });
  it('never leaves a slow ball resting inside the goal', () => {
    const { before } = examples.find((e) => e.name === 'goal')!;
    const goals = new Set<number | null>();
    for (let dy = -720; dy <= -100; dy++) {
      const { end, goal } = simulate(before, { seat: 0, cap: 0, dx: 0, dy });
      goals.add(goal);
      if (goal === null) expect(end.ball.y, `power ${-dy}`).toBeGreaterThanOrEqual(0);
    }
    expect(goals).toEqual(new Set([0, null]));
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
