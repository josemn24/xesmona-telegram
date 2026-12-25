import { describe, expect, it } from 'vitest';
import { musicVolume } from './music';
import { FPS, planVideo, type PlannedLine } from './timeline';

const { takes, frames } = planVideo({});
const take = (id: string) => takes.find((planned) => planned.take.id === id)!;
const middleOf = (id: string, { start, seconds }: PlannedLine) =>
  take(id).from + (start + seconds / 2) * FPS;

describe('The background music', () => {
  it('stays low under every line', () => {
    for (const {
      take: { id },
      lines,
    } of takes) {
      for (const line of lines) {
        expect(musicVolume(takes, middleOf(id, line))).toBeLessThanOrEqual(0.1601);
      }
    }
  });

  it('is silent for the whole take of the commitment', () => {
    const { from, frames: length } = take('7');
    expect(musicVolume(takes, from - 1)).toBeGreaterThan(0);
    for (let i = 0; i < length; i++) expect(musicVolume(takes, from + i)).toBe(0);
    expect(musicVolume(takes, from + length + FPS)).toBeGreaterThan(0);
  });

  it('is loudest on the call to action, and fades out', () => {
    const volumes = Array.from({ length: frames }, (_, frame) => musicVolume(takes, frame));
    expect(volumes.indexOf(Math.max(...volumes))).toBeGreaterThan(take('end').from);
    expect(volumes.at(-1)).toBeLessThan(0.02);
  });
});
