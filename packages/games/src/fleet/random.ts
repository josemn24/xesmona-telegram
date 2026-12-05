// A random valid fleet: what the setup screen opens with, and what the bot will place (phase 2).
import { pick } from '../engine';
import { CELL_COUNT, FLEET, fits, type Ship } from './engine';

/** Restarts before giving up; with 12 cells on 64 a restart is already rare. */
const MAX_RESTARTS = 1000;

/**
 * Places the ships longest first, each at a random position among those that fit. When a ship
 * finds no room the whole fleet starts again, instead of searching, so it never gets stuck.
 */
export function randomFleet(rng: () => number): Ship[] {
  const lengths = [...FLEET].sort((a, b) => b - a);
  for (let restart = 0; restart < MAX_RESTARTS; restart++) {
    const fleet: Ship[] = [];
    for (const length of lengths) {
      const options: Ship[] = [];
      for (let cell = 0; cell < CELL_COUNT; cell++) {
        for (const vertical of [false, true]) {
          const ship = { cell, length, vertical };
          if (fits(fleet, -1, ship)) options.push(ship);
        }
      }
      if (options.length === 0) break;
      fleet.push(pick(options, rng));
    }
    if (fleet.length === lengths.length) return fleet;
  }
  throw new Error('No room for the fleet');
}
