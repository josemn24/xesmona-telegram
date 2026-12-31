// The screen of each Mini App game, by its `gameType`. Each screen is its own chunk, loaded once
// the lookup has said which game an id is. Keyed by the type string, not the engine's `type`,
// so no engine lands in the main chunk.
import type { GameLookup } from '@xesmona/games/api';
import type { ComponentType } from 'react';

export type GameScreen = ComponentType<{ snapshot: GameLookup }>;

export const SCREENS: Record<string, () => Promise<{ default: GameScreen }>> = {
  'four-in-a-row': () => import('../four-in-a-row/FourInARowScreen'),
  walls: () => import('../walls/WallsScreen'),
  'wall-race': () => import('../walls/WallRaceScreen'),
  'dots-and-boxes': () => import('../dots-and-boxes/DotsAndBoxesScreen'),
  fleet: () => import('../fleet/FleetScreen'),
  caps: () => import('../caps/CapsScreen'),
  'cap-sumo': () => import('../cap-sumo/CapSumoScreen'),
  'cap-golf': () => import('../cap-golf/CapGolfScreen'),
  chess: () => import('../chess/ChessScreen'),
  'five-in-a-row': () => import('../five-in-a-row/FiveInARowScreen'),
};

/** The loader of a game type's screen; undefined for a type this build doesn't know. */
export function screenLoader(gameType: string) {
  return Object.hasOwn(SCREENS, gameType) ? SCREENS[gameType] : undefined;
}

/**
 * The chat command that starts each game, for the end of a competitive game, which has no rematch
 * (ADR 0019): "Start another with /walls". Must match each game's `command` in apps/bot-games; screens.test.ts checks the keys.
 */
export const GAME_COMMANDS: Record<string, string> = {
  'four-in-a-row': 'four',
  walls: 'walls',
  'wall-race': 'wallsrace',
  'dots-and-boxes': 'boxes',
  fleet: 'fleet',
  caps: 'caps',
  'cap-sumo': 'sumo',
  'cap-golf': 'golf',
  chess: 'chess',
  'five-in-a-row': 'five',
};
