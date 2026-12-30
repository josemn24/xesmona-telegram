import { applyMove, outcome } from '@xesmona/games/five-in-a-row';
import { describe, expect, it } from 'vitest';
import { SAMPLES } from './samples';

describe('the Lab positions', () => {
  // Reading them already plays them with the engine.
  it.each(SAMPLES.map(({ name, state }) => [name, state] as const))('%s isn’t over', (_, state) => {
    expect(outcome(state)).toBeNull();
  });

  it('Black wins at either end of its four', () => {
    const { state } = SAMPLES.find(({ name }) => name === 'Black wins')!;
    for (const cell of [16, 71]) {
      const next = applyMove(state, 0, cell);
      expect(next.ok && outcome(next.state)).toMatchObject({ winner: 0 });
    }
  });
});
