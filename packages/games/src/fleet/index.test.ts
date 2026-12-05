import { describe, expect, it } from 'vitest';
import { fleet, randomFleet, validFleet, viewFor, type Ship, type State } from './index';

/** A deterministic random source (mulberry32). */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('randomFleet', () => {
  it('always builds a valid fleet', () => {
    for (let seed = 0; seed < 3000; seed++) {
      expect(validFleet(randomFleet(seeded(seed)))).toBe(true);
    }
  });
});

describe('parseMove and encodeMove', () => {
  it('reads shots and fleets and refuses anything else', () => {
    const ships = randomFleet(seeded(1));
    expect(fleet.parseMove({ shot: 5 })).toEqual({ shot: 5 });
    expect(fleet.parseMove(fleet.encodeMove({ fleet: ships }))).toEqual({ fleet: ships });
    expect(fleet.parseMove({ shot: 64 })).toBeUndefined();
    expect(fleet.parseMove({ shot: 1.5 })).toBeUndefined();
    expect(fleet.parseMove({ fleet: ships.slice(1) })).toBeUndefined();
    expect(fleet.parseMove({ fleet: [{ cell: 0, length: 4, vertical: 'no' }] })).toBeUndefined();
    expect(fleet.parseMove(null)).toBeUndefined();
  });

  it('retries only fleets after a lost version race', () => {
    expect(fleet.simultaneous({ fleet: [] })).toBe(true);
    expect(fleet.simultaneous({ shot: 0 })).toBe(false);
  });
});

describe('viewFor', () => {
  const ships: [Ship[], Ship[]] = [randomFleet(seeded(2)), randomFleet(seeded(3))];
  const placed: State = { fleets: ships, shots: [[], []], starting: 0, turn: 0 };

  /** Every ship cell anywhere in a view, as JSON, to catch leaks in any field. */
  const leaks = (view: unknown, hidden: Ship[]) => {
    const json = JSON.stringify(view);
    return hidden.filter((ship) => json.includes(JSON.stringify(ship)));
  };

  it('shows a player their own fleet and none of the opponent’s ships', () => {
    const view = viewFor(placed, 0);
    expect(view.fleets[0]).toEqual(ships[0]);
    expect(view.fleets[1]).toEqual([]);
    expect(leaks(view, ships[1])).toEqual([]);
    expect(leaks(viewFor(placed, null), [...ships[0], ...ships[1]])).toEqual([]);
  });

  it('hides a fleet that is not ready yet but says who is ready', () => {
    const view = viewFor({ ...placed, fleets: [ships[0], null] }, 1);
    expect(view.ready).toEqual([true, false]);
    expect(view.fleets).toEqual([[], []]);
  });

  it('reveals a ship once it sinks, and both fleets at the end', () => {
    const target = ships[1][0];
    if (!target) throw new Error('no ship');
    const cells = Array.from({ length: target.length }, (_, i) =>
      target.vertical ? target.cell + i * 8 : target.cell + i,
    );
    const sunk: State = { ...placed, shots: [cells, []] };
    const view = viewFor(sunk, 0);
    expect(view.fleets[1]).toEqual([target]);
    expect(view.shots[0].map((s) => s.result)).toEqual([
      ...cells.slice(1).map(() => 'hit'),
      'sunk',
    ]);
    expect(leaks(viewFor(sunk, null), ships[1].slice(1))).toEqual([]);

    const all = ships[1].flatMap((ship) =>
      Array.from({ length: ship.length }, (_, i) =>
        ship.vertical ? ship.cell + i * 8 : ship.cell + i,
      ),
    );
    const over: State = { ...placed, shots: [all, []] };
    expect(viewFor(over, null).fleets).toEqual(ships);
    expect(viewFor(over, 1).fleets).toEqual(ships);
  });
});
