import { describe, expect, it } from 'vitest';
import { gameIdFromHex, gameIdToHex, isGameId, isGameIdHex } from './api';

const ID = '3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d';
const HEX = '3f2b8c1e9a4d4e7b8c215d6f7a8b9c0d';

describe('game id helpers', () => {
  it('converts a game id to 32 hex chars and back', () => {
    expect(gameIdToHex(ID)).toBe(HEX);
    expect(gameIdFromHex(gameIdToHex(ID))).toBe(ID);
    expect(isGameIdHex(gameIdToHex(ID))).toBe(true);
  });

  it('accepts only lowercase UUIDs with dashes as game ids', () => {
    expect(isGameId(ID)).toBe(true);
    expect(isGameId(ID.toUpperCase())).toBe(false);
    expect(isGameId(HEX)).toBe(false);
    expect(isGameId('not-a-uuid')).toBe(false);
  });

  it('accepts only 32 lowercase hex chars as hex ids', () => {
    expect(isGameIdHex(HEX)).toBe(true);
    expect(isGameIdHex(HEX.slice(1))).toBe(false);
    expect(isGameIdHex(`${HEX}0`)).toBe(false);
    expect(isGameIdHex(HEX.toUpperCase())).toBe(false);
    expect(isGameIdHex(ID)).toBe(false);
    expect(isGameIdHex('a.b')).toBe(false);
    expect(isGameIdHex('spike')).toBe(false);
  });
});
