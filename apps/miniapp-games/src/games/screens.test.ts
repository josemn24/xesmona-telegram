import { dotsAndBoxes } from '@xesmona/games/dots-and-boxes';
import { capGolf } from '@xesmona/games/cap-golf';
import { capSumo } from '@xesmona/games/cap-sumo';
import { caps } from '@xesmona/games/caps';
import { chess } from '@xesmona/games/chess';
import { fiveInARow } from '@xesmona/games/five-in-a-row';
import { fleet } from '@xesmona/games/fleet';
import { fourInARow } from '@xesmona/games/four-in-a-row';
import { wallRace, walls } from '@xesmona/games/walls';
import { describe, expect, it } from 'vitest';
import { GAME_COMMANDS, SCREENS, screenLoader } from './screens';

describe('screens', () => {
  it("are keyed by the engines' game types", () => {
    expect(Object.keys(SCREENS)).toEqual([
      fourInARow.type,
      walls.type,
      wallRace.type,
      dotsAndBoxes.type,
      fleet.type,
      caps.type,
      capSumo.type,
      capGolf.type,
      chess.type,
      fiveInARow.type,
    ]);
  });

  it('have a chat command for every game, for the end of a competitive game', () => {
    expect(Object.keys(GAME_COMMANDS)).toEqual(Object.keys(SCREENS));
  });

  it('know no other type, not even an inherited key', () => {
    expect(screenLoader(fourInARow.type)).toBeTypeOf('function');
    expect(screenLoader('tic-tac-toe')).toBeUndefined();
    expect(screenLoader('constructor')).toBeUndefined();
  });
});
