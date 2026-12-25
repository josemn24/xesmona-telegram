import { describe, expect, it } from 'vitest';
import { COMPETITIVE_TAKES } from './competitive-script';
import { musicVolume } from './music';
import { FPS, planVideo, TAKES } from './timeline';

const { takes, frames } = planVideo({}, COMPETITIVE_TAKES);

describe('The competitive mode video', () => {
  it('lasts less than 55 seconds', () => {
    expect(frames).toBeLessThan(55 * FPS);
  });

  it('gives every line time to be said', () => {
    for (const { seconds, lines } of takes) {
      for (const line of lines) expect(line.start + line.seconds).toBeLessThanOrEqual(seconds);
    }
  });

  it('shares no audio file with the invitation', () => {
    const names = [...TAKES, ...COMPETITIVE_TAKES].flatMap(({ voice }) =>
      voice.map(({ name }) => name),
    );
    expect(new Set(names).size).toBe(names.length);
  });

  it('has music from start to end, with no silence', () => {
    for (let frame = FPS; frame < frames - 2 * FPS; frame++) {
      expect(musicVolume(takes, frame)).toBeGreaterThan(0.1);
    }
    expect(musicVolume(takes, frames - 1)).toBeLessThan(0.02);
  });
});
