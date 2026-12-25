// The site clips' made-up tournament says what the video says.
import { describe, expect, it } from 'vitest';
import { ROUNDS, sceneData, TIE_COUNT, type Scene } from '../../site/scenes';
import { buildView } from '../../../tournament/src/site/view';

const view = (scene: Scene) => {
  const { tournament, now } = sceneData(scene);
  return buildView(tournament, now);
};

describe('The site clips', () => {
  it('plays six rounds of eight matches', () => {
    const { rounds } = view({ show: 'table', roundsPlayed: ROUNDS });
    expect(rounds.map((round) => round.played)).toEqual([8, 8, 8, 8, 8, 8]);
  });

  it('leaves the top eight in order, with no shared place at the cut', () => {
    const { table, bracket } = view({ show: 'table', roundsPlayed: ROUNDS });
    expect(table.slice(0, 9).some((row) => row.shared)).toBe(false);
    expect(bracket.provisional).toBe(false);
    expect(bracket.seeds).toEqual(table.slice(0, 8).map((row) => row.player));
  });

  it('decides one tie at a time, down to a champion', () => {
    for (let tiesPlayed = 0; tiesPlayed <= TIE_COUNT; tiesPlayed++) {
      const { ties } = view({ show: 'bracket', tiesPlayed }).bracket;
      expect(ties.filter((tie) => tie.winner !== undefined)).toHaveLength(tiesPlayed);
    }
    const { ties } = view({ show: 'bracket', tiesPlayed: TIE_COUNT }).bracket;
    expect(ties.find((tie) => tie.stage === 'final')?.winner).toBe('kira');
  });
});
