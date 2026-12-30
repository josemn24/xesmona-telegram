import {
  DEFAULTS,
  HOLES,
  START,
  applyMove,
  initialState,
  isIn,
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

it('ends the path of a pull where the cap would sink, unless it touches something before', () => {
  const far = [
    { x: 560, y: 960 },
    { x: 40, y: 960 },
    { x: 500, y: 960 },
  ] as const;
  let sunk = 0;
  for (const hole of HOLES.filter(({ water }) => water.length))
    for (const from of [
      { x: 300, y: 650 },
      { x: 200, y: 700 },
      { x: 420, y: 480 },
    ])
      for (let i = 0; i < 72; i++) {
        const angle = (i * Math.PI) / 36;
        const dx = Math.round(Math.cos(angle) * 990),
          dy = Math.round(Math.sin(angle) * 990);
        const before: Pieces = [from, ...far];
        const contact = contactOf(hole, before, { seat: 0, dx, dy });
        const { drops } = replay(hole, { seat: 0, dx, dy, before }, initialSkins);
        const wet = hole.water.some((area) =>
          isIn({ x: contact.x + dx / 990, y: contact.y + dy / 990 }, area),
        );
        // Never past the bank: the last point of the path is still on the grass.
        const back = { x: contact.x - dx / 990, y: contact.y - dy / 990 };
        expect(hole.water.some((area) => isIn(back, area))).toBe(false);
        if (!wet) continue;
        sunk++;
        const drop = drops.find(({ piece }) => piece === 0);
        expect(drop?.into).toBe('water');
        const reach = Math.hypot(contact.x - from.x, contact.y - from.y);
        const last = Math.hypot(drop!.from.x - from.x, drop!.from.y - from.y);
        expect(Math.abs(reach - last)).toBeLessThan(DEFAULTS.speed + 1);
      }
  expect(sunk).toBeGreaterThan(20);
  // A ball behind the pond is out of reach, and one before it isn't.
  const [pond] = HOLES as [Hole];
  const shot = { seat: 0, dx: 0, dy: -1000 } as const;
  const cap = { x: 300, y: 660 };
  const behind: Pieces = [cap, far[0], { x: 300, y: 380 }, far[2]];
  expect(contactOf(pond, behind, shot)).toEqual({ x: 300, y: 550 });
  const ahead: Pieces = [cap, far[0], { x: 300, y: 590 }, far[2]];
  expect(contactOf(pond, ahead, shot)).toEqual({ x: 300, y: 640 });
});
