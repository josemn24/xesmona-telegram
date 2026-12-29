import {
  DEFAULTS,
  HOLES,
  START,
  applyMove,
  initialState,
  type Hole,
  type Pieces,
  type PlayedShot,
} from '@xesmona/games/cap-golf';
import { describe, expect, it } from 'vitest';
import { contactOf } from './aim';
import { initialSkins } from './ball';
import { dropMs, highlightMs, replay, sample } from './replay';

/** Plays a shot by seat 0 and gives it with the board it was saved with. */
function played(pieces: Pieces, dx: number, dy: number) {
  const result = applyMove({ ...initialState(0), pieces }, 0, { dx, dy });
  if (!result.ok) throw new Error(result.reason);
  return { shot: result.state.last!, end: result.state.pieces };
}
const [hole] = HOLES as [Hole];
const { x, y } = hole.cup;

describe('the replay of a shot', () => {
  it('starts at the board before it and ends at the saved one', () => {
    const { shot, end } = played(START, 0, -600);
    const run = replay(hole, shot, initialSkins);
    expect(sample(run, 0)).toMatchObject({ pieces: START, skins: initialSkins, done: false });
    const last = sample(run, run.duration);
    expect(last).toMatchObject({ pieces: end, dropping: [], done: true });
    // Only the ball that moved has rolled.
    expect(last.skins[0]).not.toEqual(initialSkins[0]);
    expect(last.skins[1]).toBe(initialSkins[1]);
  });
  it('shows a ball going into the hole, and then without it', () => {
    const before: Pieces = [{ x, y: y + 160 }, START[1], { x, y: y + 100 }, START[3]];
    const { shot, end } = played(before, 0, -500);
    const run = replay(hole, shot, initialSkins);
    const [drop] = run.drops;
    expect(drop).toMatchObject({ piece: 2, into: 'hole' });
    const half = sample(run, drop!.at + dropMs / 2);
    expect(half.pieces[2]).toBeNull();
    expect(half.dropping).toMatchObject([{ piece: 2, x, y, progress: expect.closeTo(0.5) }]);
    expect(end[2]).toBeNull();
    // However soon the rest stops, there is time to see it drop.
    expect(run.duration).toBeGreaterThanOrEqual(drop!.at + dropMs);
  });
  it('brings a cap back from the water only once it has sunk', () => {
    const before: Pieces = [{ x: 300, y: 660 }, START[1], { x: 100, y: 500 }, START[3]];
    const { shot } = played(before, 0, -400);
    const run = replay(hole, shot, initialSkins);
    const { at } = run.drops[0]!;
    for (const ms of [at, at + dropMs - 1]) {
      expect(sample(run, ms).pieces[0]).toBeNull();
      expect(sample(run, ms).dropping).toMatchObject([{ piece: 0, into: 'water' }]);
    }
    expect(sample(run, run.duration)).toMatchObject({ pieces: before, dropping: [] });
  });
  it('rings the bot’s cap first, and then is the same shot', () => {
    const { shot } = played(START, 0, -600);
    const plain = replay(hole, shot, initialSkins),
      bot = replay(hole, shot, initialSkins, undefined, true);
    expect(sample(bot, highlightMs - 1)).toEqual({ ...sample(plain, 0), highlight: 0 });
    for (const ms of [0, 200, plain.duration])
      expect(sample(bot, highlightMs + ms)).toEqual(sample(plain, ms));
  });
});

it('draws the path of a pull up to where the cap really first touches something', () => {
  // Against the physics itself: up to there it goes straight, at every angle.
  const from = { x: 400, y: 700 };
  const before: Pieces = [from, { x: 520, y: 700 }, { x: 400, y: 600 }, { x: 330, y: 760 }];
  // The last hole has walls at an angle around this cap.
  for (const hole of [HOLES[0]!, HOLES[5]!])
    for (let i = 0; i < 48; i++) {
      const angle = (i * Math.PI) / 24;
      const dx = Math.round(Math.cos(angle) * 990),
        dy = Math.round(Math.sin(angle) * 990);
      const shot: PlayedShot = { seat: 0, dx, dy, before };
      const contact = contactOf(hole, before, shot);
      const reach = Math.hypot(contact.x - from.x, contact.y - from.y);
      let furthest = 0;
      for (const [cap, ...others] of replay(hole, shot, initialSkins).frames.slice(0, -1)) {
        const off = cap && Math.abs((cap.x - from.x) * dy - (cap.y - from.y) * dx) / 990;
        if (
          !cap ||
          off! > 0.01 ||
          others.some((p, j) => p?.x !== before[j + 1]!.x || p.y !== before[j + 1]!.y)
        )
          break;
        const d = ((cap.x - from.x) * dx + (cap.y - from.y) * dy) / 990;
        if (d < furthest) break;
        furthest = d;
      }
      // It may touch something up to a full step after the last frame before it.
      expect(furthest).toBeLessThan(reach + 1);
      if (reach < 300) expect(furthest).toBeGreaterThan(reach - DEFAULTS.speed - 1);
    }
});
