import { describe, expect, it } from 'vitest';
import { firstContact } from './aim';
import { guideGeometry } from './guide';
import { aimError, drill, guides } from './guideLab';

describe('aim assistance', () => {
  const origin = { x: 0, y: 0 };
  const at = (x: number) => guideGeometry(origin, { x, y: 0 });
  it('defaults to Progressive and never marks a truncated endpoint as contact', () => {
    const contact = { x: 300, y: 400 };
    expect(guideGeometry(origin, contact)).toEqual(
      guideGeometry(origin, contact, guides.Progressive),
    );
    expect(guideGeometry(origin, contact)).toMatchObject({
      end: { x: 240, y: 320 },
      circleOpacity: 0,
    });
    expect(guideGeometry(origin, contact, guides.Original)).toMatchObject({
      end: contact,
      circleOpacity: 0.72,
    });
    expect(guideGeometry(origin, contact, guides.Limited)).toMatchObject({
      end: { x: 180, y: 240 },
      circleOpacity: 0,
    });
    expect(guideGeometry(origin, contact, guides['No Circle'])).toMatchObject({
      end: contact,
      circleOpacity: 0,
    });
    expect(guideGeometry(origin, contact, guides.Expert)).toMatchObject({
      opacity: 0,
      circleOpacity: 0,
    });
  });
  it('fades the contact ring first and keeps a fixed line fade even for partial segments', () => {
    expect(at(200).circleOpacity).toBe(0.72);
    expect(at(250).circleOpacity).toBe(0.36);
    expect(at(300).circleOpacity).toBe(0);
    expect(at(350).gradient).toEqual({ start: 0.75, end: { x: 400, y: 0 } });
    expect(at(500).end.x).toBe(400);
    expect(guideGeometry(origin, origin, { ...guides.Progressive, line: 50 }).gradient).toBeNull();
  });
  it.each([
    [2, 188],
    [0, 479],
  ])('has a clear centre shot from cap %i', (cap, range) => {
    const from = drill.caps[cap]!;
    const move = { cap, dx: drill.ball.x - from.x, dy: drill.ball.y - from.y };
    expect(aimError(move)).toBe(0);
    expect(aimError({ ...move, dx: -move.dy, dy: move.dx })).toBeCloseTo(90);
    const contact = firstContact(drill, cap, move);
    expect(Math.round(Math.hypot(contact.x - from.x, contact.y - from.y))).toBe(range);
  });
});
