import { describe, it, expect } from 'vitest';
import { CAP, KICKOFF_MAX_SHOT, MAX_SHOT, MIN_SHOT, layout, mirror } from '@xesmona/games/caps';

const kickoff = () => layout(['balanced', 'balanced']);
import {
  DEFAULT_POWER,
  DEFAULT_PULL,
  aim,
  powerLabel,
  pick,
  firstContact,
  edgeZoom,
  EDGE_GUTTER,
  MIN_ZOOM,
} from './aim';

// A drag that has left its touch-down point (CSS pixels).
const MOVED = 100;

describe('pulling a cap', () => {
  const centre = { x: 32, y: 500 };
  const board = kickoff();
  board.caps[1] = centre;
  const scale = 310 / 600;
  it('defaults to fixed power and a single MAX cue on a limited pull', () => {
    expect(DEFAULT_POWER).toEqual({ variant: 'context', fixed: true, buzz: true });
    const shot = aim(
      0,
      centre,
      MOVED,
      { x: centre.x - 96, y: 500 },
      0.5,
      DEFAULT_PULL,
      KICKOFF_MAX_SHOT,
    )!;
    expect(shot.move.dx).toBe(KICKOFF_MAX_SHOT);
    expect(powerLabel(DEFAULT_POWER.variant, shot.move, KICKOFF_MAX_SHOT, shot.capped)).toBe('MAX');
  });
  it('uses the same pull until the kick-off cap, and preserves adapted pull as a control', () => {
    const shot = (distance: number, limit: number, fixed: boolean) =>
      aim(
        1,
        centre,
        distance,
        { x: centre.x - 2 * distance, y: 500 },
        0.5,
        DEFAULT_PULL,
        limit,
        fixed,
      )!;
    expect(shot(40, 470, true)).toEqual(shot(40, 1000, true));
    expect(shot(40, 470, true).move.dx).toBe(435);
    expect(shot(42, 470, true)).toEqual({ move: { cap: 1, dx: 470, dy: 0 }, capped: true });
    expect(shot(40, 470, false).move.dx).toBe(205);
    expect(shot(64, 470, false).capped).toBe(true);
    expect(shot(64, 1000, true).move.dx).toBe(1000);
  });
  it('shows the contextual badge only on a capped kick-off, including diagonal shots', () => {
    const shot = aim(
      0,
      centre,
      MOVED,
      { x: 200, y: 300 },
      scale,
      DEFAULT_PULL,
      KICKOFF_MAX_SHOT,
      true,
    )!;
    expect(powerLabel('context', shot.move, 470, shot.capped)).toBe('MAX');
    expect(powerLabel('context', shot.move, 470, false)).toBeNull();
    expect(powerLabel('context', shot.move, 1000, true)).toBeNull();
    expect(powerLabel('minimal', shot.move, 470, true)).toBeNull();
    expect(powerLabel('live', { cap: 1, dx: 0, dy: -240 }, 470, false)).toBe('24%');
  });
  it('can shoot at full power from the outside of the cap in a 390px viewport', () => {
    const grab = { x: 0, y: 500 };
    const release = { x: centre.x - DEFAULT_PULL / scale, y: 500 };
    const box = { left: 40, top: 0, width: 310, height: 600 };
    const at = box.left + centre.x * scale;
    const zoom = edgeZoom(
      { x: at, y: 250 },
      box,
      { width: 390, height: 600 },
      DEFAULT_PULL + EDGE_GUTTER,
    )!;
    const origin = box.left + zoom.x;
    expect(origin + (at - origin) * zoom.scale).toBeCloseTo(DEFAULT_PULL + EDGE_GUTTER);
    expect(pick(board, 0, grab, scale)).toBe(1);
    expect(aim(1, centre, MOVED, release, scale)?.move).toEqual({ cap: 1, dx: MAX_SHOT, dy: 0 });
  });
  it('picks the nearest own piece and cancels taps and returns', () => {
    const outside = { x: -5, y: 500 };
    expect(pick(board, 0, outside, scale)).toBe(1);
    expect(pick(board, 1, outside, scale)).toBeNull();
    expect(aim(1, centre, 0, outside, scale)).toBeNull();
    expect(aim(1, centre, MOVED, centre, scale)).toBeNull();
  });
  it('mirrors aim, and the guide ends where the edge first touches the ball', () => {
    const grab = mirror(centre);
    const move = aim(1, grab, MOVED, { x: grab.x + 150, y: 500 }, scale);
    expect(move?.move).toEqual({ cap: 1, dx: -MAX_SHOT, dy: 0 });
    expect(firstContact(board, 1, { cap: 1, dx: 1000, dy: 0 })).toEqual({ x: 250, y: 500 });
    expect(firstContact(board, 1, { cap: 1, dx: -1000, dy: 0 })).toEqual(centre);
  });
  it.each([KICKOFF_MAX_SHOT, MAX_SHOT])(
    'keeps a full pull and diagonal rounding within %i',
    (limit) => {
      expect(
        aim(
          1,
          centre,
          MOVED,
          { x: centre.x - DEFAULT_PULL / scale, y: 500 },
          scale,
          DEFAULT_PULL,
          limit,
        )?.move.dx,
      ).toBe(limit);
      let valid = true;
      for (let i = 0; i < 3600; i++) {
        for (const d of [CAP + 0.1, 50, 96, 134]) {
          const p = { x: centre.x + Math.cos(i) * d, y: centre.y + Math.sin(i) * d };
          const shot = aim(1, centre, MOVED, p, scale, DEFAULT_PULL, limit)!.move;
          const sq = shot.dx ** 2 + shot.dy ** 2;
          if (
            !Number.isInteger(shot.dx) ||
            !Number.isInteger(shot.dy) ||
            sq < MIN_SHOT ** 2 ||
            sq > limit ** 2
          )
            valid = false;
        }
      }
      expect(valid).toBe(true);
    },
  );
});

describe('edge zoom', () => {
  // A 430 × 932 phone with the pitch drawn edge to edge (632 units across).
  const viewport = { width: 430, height: 932 };
  const scale = 430 / 632;
  const box = { left: 0, top: 120, width: 430, height: 1100 * scale };
  const need = DEFAULT_PULL + EDGE_GUTTER;
  const wall = (16 + CAP) * scale;
  const after = (at: number, origin: number, s: number) => origin + s * (at - origin);

  it('leaves a cap with room on every side alone', () => {
    expect(edgeZoom({ x: 215, y: 500 }, box, viewport, need)).toBeNull();
  });
  it('shrinks towards the far side so a cap on the wall can be pulled fully', () => {
    const cap = { x: wall, y: 500 };
    const zoom = edgeZoom(cap, box, viewport, need)!;
    expect(zoom.scale).toBeGreaterThan(0.9);
    expect(zoom.scale).toBeLessThan(1);
    expect(zoom.x).toBe(430);
    expect(zoom.y).toBe(500 - box.top);
    expect(after(cap.x, zoom.x, zoom.scale)).toBeCloseTo(need);
    expect(after(cap.y, box.top + zoom.y, zoom.scale)).toBe(cap.y);
    const right = edgeZoom({ x: 430 - wall, y: 500 }, box, viewport, need)!;
    expect(right.x).toBe(0);
    expect(right.scale).toBeCloseTo(zoom.scale);
  });
  it('handles both axes in a corner and never shrinks past the minimum', () => {
    const cap = { x: wall, y: 920 };
    const corner = edgeZoom(cap, box, viewport, need)!;
    expect(corner.x).toBe(430);
    expect(corner.y).toBe(0);
    // The tighter axis decides; the other ends with more than enough room.
    expect(after(cap.y, box.top, corner.scale)).toBeLessThanOrEqual(932 - need + 1e-9);
    expect(after(cap.x, corner.x, corner.scale)).toBeGreaterThanOrEqual(need);
    expect(edgeZoom(cap, box, viewport, need, 0.97)!.scale).toBe(0.97);
    // Even at the very edge a phone needs far less than the minimum.
    expect(edgeZoom({ x: 2, y: 500 }, box, viewport, need)!.scale).toBeGreaterThan(MIN_ZOOM);
  });
  it('gives up on an axis too short for both sides', () => {
    expect(edgeZoom({ x: 40, y: 500 }, box, { width: 80, height: 932 }, need)).toBeNull();
  });
});
