import { describe, expect, it } from 'vitest';
import { FPS, GAME_SHOTS, planVideo, SEALS_SECONDS, TAKES } from './timeline';

const take = (plan: ReturnType<typeof planVideo>, id: string) =>
  plan.takes.find((planned) => planned.take.id === id)!;

describe('The timeline', () => {
  it('lasts the 73 seconds of the storyboard while there is no voice', () => {
    expect(planVideo({}).frames).toBe(73 * FPS);
  });

  it('puts each take right after the one before', () => {
    let end = 0;
    for (const { from, frames } of planVideo({}).takes) {
      expect(from).toBe(end);
      end = from + frames;
    }
  });

  it('makes a take longer when its voice needs it, and moves the rest', () => {
    const plan = planVideo({ 'take-06': { file: 'take-06.mp3', seconds: 5.3 } });
    expect(take(plan, '6').seconds).toBeCloseTo(6);
    expect(take(plan, '7').from).toBe((35 + 2) * FPS);
  });

  it('keeps the pause before "compromiso", however long the first half is', () => {
    const plan = planVideo({ 'take-07-1': { file: 'take-07-1.mp3', seconds: 2 } });
    const [first, second] = take(plan, '7').lines;
    expect(second!.start - (first!.start + first!.seconds)).toBeCloseTo(0.7);
  });

  it("never speaks over a game's name that runs long", () => {
    const plan = planVideo({ 'take-03-1': { file: 'take-03-1.mp3', seconds: 1.5 } });
    const [walls, ships] = take(plan, '3').lines;
    expect(ships!.start).toBeCloseTo(walls!.start + 1.5);
    expect(ships!.late).toBeCloseTo(0.3);
  });

  it('starts the name of each game on its shot', () => {
    let start = SEALS_SECONDS;
    const starts = GAME_SHOTS.map(({ seconds }) => (start += seconds) - seconds);
    const [three] = TAKES.filter(({ id }) => id === '3');
    three!.voice.forEach((line, i) => {
      expect('at' in line && line.at).toBeCloseTo(starts[i]!);
    });
  });

  it('has one audio file per line', () => {
    const names = TAKES.flatMap(({ voice }) => voice.map(({ name }) => name));
    expect(new Set(names).size).toBe(names.length);
  });
});
