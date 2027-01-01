import { CHAT_GAMES } from '@xesmona/bot-games/catalog';
import { describe, expect, it } from 'vitest';
import { GAME_COMMANDS, SCREENS, screenLoader } from './screens';

/** The bot's own list, so a game added or renamed there fails here until both agree. */
const miniAppGames = CHAT_GAMES.filter((game) => game.play.miniApp);

describe('screens', () => {
  it('exist for every Mini App game the bot offers, and no other', () => {
    expect(Object.keys(SCREENS).sort()).toEqual(miniAppGames.map((g) => g.engine.type).sort());
  });

  it("have each game's own chat command, for the end of a competitive game", () => {
    expect(GAME_COMMANDS).toEqual(
      Object.fromEntries(miniAppGames.map((g) => [g.engine.type, g.command])),
    );
  });

  it('know no other type, not even an inherited key', () => {
    expect(screenLoader('four-in-a-row')).toBeTypeOf('function');
    expect(screenLoader('tic-tac-toe')).toBeUndefined();
    expect(screenLoader('constructor')).toBeUndefined();
  });
});
