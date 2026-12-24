import { expect, it } from 'vitest';
import { DEFAULTS, initialState, simulate } from '@xesmona/games/caps';
import { examples } from '@xesmona/games/caps/reference';
import { aim } from './aim';
import { measure, profiles, profileNames } from './gameplayLab';

it('matches the live physics for every reference shot in Tactical', () => {
  for (const { before, shot } of examples) {
    expect(simulate(before, shot, { ...DEFAULTS, ...profiles.Tactical })).toEqual(
      simulate(before, shot),
    );
  }
});

it('reduces cap travel on the bank demo while preserving the first impulse', () => {
  const state = initialState(0, DEFAULTS, 12345);
  state.caps[0] = { x: 300, y: 580 };
  state.ball = { x: 445, y: 545 };
  const move = { cap: 0, dx: 950, dy: 0 };
  const rows = profileNames.map((name) => measure(state, move, { ...DEFAULTS, ...profiles[name] }));
  expect(rows.map((r) => Math.round(r.capTravel))).toEqual([626, 544, 484, 400]);
  expect(rows.map((r) => r.walls)).toEqual([4, 3, 2, 2]);
  expect(rows[0]!.speed).toBeGreaterThan(0);
  expect(new Set(rows.map((r) => r.speed)).size).toBe(1);
  expect(measure(state, move)).toEqual(rows[2]);
});

it('uses the profile curve on manual pulls and respects the kick-off limit', () => {
  for (const name of profileNames) {
    const { pull, exponent } = profiles[name];
    const shot = (distance: number, limit = 1000) =>
      aim(
        0,
        { x: 0, y: 0 },
        distance,
        { x: -distance / 0.5, y: 0 },
        0.5,
        pull,
        limit,
        true,
        exponent,
      );
    expect(shot((16 + pull) / 2)?.move.dx).toBe(Math.round(1000 * 0.5 ** exponent));
    expect(shot(pull)?.move.dx).toBe(1000);
    expect(shot(pull, 460)?.move.dx).toBe(460);
    expect(shot(16)).toBeNull();
  }
});
