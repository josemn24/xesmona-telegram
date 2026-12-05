import { dotsAndBoxes } from '@xesmona/games/dots-and-boxes';
import { fleet } from '@xesmona/games/fleet';
import { fourInARow } from '@xesmona/games/four-in-a-row';
import { wallRace, walls } from '@xesmona/games/walls';
import { describe, expect, it } from 'vitest';
import { SCREENS, screenLoader } from './screens';

describe('screens', () => {
  it("are keyed by the engines' game types", () => {
    expect(Object.keys(SCREENS)).toEqual([
      fourInARow.type,
      walls.type,
      wallRace.type,
      dotsAndBoxes.type,
      fleet.type,
    ]);
  });

  it('know no other type, not even an inherited key', () => {
    expect(screenLoader(fourInARow.type)).toBeTypeOf('function');
    expect(screenLoader('tic-tac-toe')).toBeUndefined();
    expect(screenLoader('constructor')).toBeUndefined();
  });
});
