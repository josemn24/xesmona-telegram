import {
  HOLES,
  applyMove,
  initialState,
  type Caps,
  type PlayedShot,
  type State,
} from '@xesmona/games/cap-golf';
import { describe, expect, it } from 'vitest';
import { contactOf } from './aim';
import { dropMs, highlightMs, replay, sample } from './replay';

/** Plays a shot and gives it with the board it was saved with. */
function played(fields: Partial<State>, dx: number, dy: number) {
  const result = applyMove({ ...initialState(0), ...fields }, 0, { dx, dy });
  if (!result.ok) throw new Error(result.reason);
  return { shot: result.state.recent.at(-1)!, state: result.state };
}
const far = { x: 100, y: 800 };

describe('the replay of a shot', () => {
  it('starts on the tee and ends at the saved board', () => {
    const { shot, state } = played({}, 100, -600);
    const run = replay(shot);
    expect(sample(run, 0)).toEqual({
      caps: [HOLES[0]!.tee, null],
      dropping: [],
      done: false,
    });
    expect(sample(run, run.duration)).toEqual({ caps: state.caps, dropping: [], done: true });
  });
  it('shows a cap going into the hole, and then without it', () => {
    const { shot, state } = played({ caps: [{ x: 430, y: 350 }, far] }, 0, -500);
    const run = replay(shot);
    const [drop] = run.drops;
    expect(drop).toMatchObject({ seat: 0, into: 'hole' });
    const half = sample(run, drop!.at + dropMs / 2);
    expect(half.caps).toEqual([null, far]);
    expect(half.dropping).toMatchObject([
      { seat: 0, ...HOLES[0]!.cup, progress: expect.closeTo(0.5) },
    ]);
    expect(sample(run, run.duration)).toEqual({ caps: state.caps, dropping: [], done: true });
    // However soon the rest stops, there is time to see it drop.
    expect(run.duration).toBeGreaterThanOrEqual(drop!.at + dropMs);
  });
  it('brings a cap back from the water only once it has sunk', () => {
    const from = { x: 100, y: 700 };
    const { shot, state } = played({ caps: [from, { x: 500, y: 800 }] }, 0, -500);
    const run = replay(shot);
    const { at } = run.drops[0]!;
    for (const ms of [at, at + dropMs / 2, at + dropMs - 1]) {
      expect(sample(run, ms).caps[0]).toBeNull();
      expect(sample(run, ms).dropping).toHaveLength(1);
    }
    expect(state.caps[0]).toEqual(from);
    expect(sample(run, run.duration)).toMatchObject({
      caps: [from, { x: 500, y: 800 }],
      dropping: [],
    });
  });
  it('shows a cap that goes into the water from the tee', () => {
    const { shot } = played({}, 0, -700);
    const run = replay(shot);
    expect(run.drops).toMatchObject([{ into: 'water' }]);
    expect(sample(run, run.duration).caps).toEqual([null, null]);
  });
});

describe('the replay of the bot’s shot', () => {
  it('rings its cap on the tee first, and then is the same shot', () => {
    const { shot } = played({}, 0, -600);
    const plain = replay(shot),
      bot = replay(shot, undefined, true);
    expect(sample(bot, highlightMs - 1)).toEqual({ ...sample(plain, 0), highlight: 0 });
    for (const ms of [0, 200, plain.duration])
      expect(sample(bot, highlightMs + ms)).toEqual(sample(plain, ms));
    expect(sample(plain, 0)).not.toHaveProperty('highlight');
  });
});

describe('the path of a pull', () => {
  const hole = HOLES[1]!;
  it('is where the shot really first touches something', () => {
    // Against the physics itself: up to there it goes straight, at every angle.
    for (let i = 0; i < 48; i++) {
      const angle = (i * Math.PI) / 24;
      const move = {
        dx: Math.round(Math.cos(angle) * 990),
        dy: Math.round(Math.sin(angle) * 990),
      };
      const from = { x: 400, y: 700 };
      const before: Caps = [from, { x: 520, y: 700 }];
      const contact = contactOf(hole, from, before[1], move);
      const shot: PlayedShot = { seat: 0, hole: 1, before, ...move };
      const reach = Math.hypot(contact.x - from.x, contact.y - from.y);
      const off = (p: { x: number; y: number }) =>
        Math.abs((p.x - from.x) * move.dy - (p.y - from.y) * move.dx) / 990;
      let furthest = 0;
      for (const [p, rival] of replay(shot).frames.slice(0, -1)) {
        // After a head-on hit it goes on straight, but the other cap has moved.
        if (!p || off(p) > 0.01 || rival!.x !== 520 || rival!.y !== 700) break;
        const d = ((p.x - from.x) * move.dx + (p.y - from.y) * move.dy) / 990;
        if (d < furthest) break;
        furthest = d;
      }
      // A step at full speed is up to 14 units long.
      expect(furthest).toBeLessThan(reach + 1);
      if (reach < 500) expect(furthest).toBeGreaterThan(reach - 15);
    }
  });
});
