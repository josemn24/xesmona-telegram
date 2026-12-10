import { describe, expect, it } from 'vitest';
import { readBotEnv } from './env';

const TOKEN = '123456:TEST-token_for-unit-tests';
const read = (extra: Record<string, string>) =>
  readBotEnv('games', { BOT_GAMES_TOKEN: TOKEN, ...extra });

describe('BOT_<ID>_ADMIN_IDS', () => {
  it('is left out when unset or empty', () => {
    expect(read({}).ADMIN_IDS).toBeUndefined();
    expect(read({ BOT_GAMES_ADMIN_IDS: '' }).ADMIN_IDS).toBeUndefined();
  });

  it('parses one id or several, with spaces', () => {
    expect(read({ BOT_GAMES_ADMIN_IDS: '123456789' }).ADMIN_IDS).toEqual(new Set([123456789]));
    expect(read({ BOT_GAMES_ADMIN_IDS: ' 1, 22 ,333' }).ADMIN_IDS).toEqual(new Set([1, 22, 333]));
  });

  it.each(['abc', '1,,2', '-5', '1.5', '0', '1e3', '99999999999999999999', '1,'])(
    'fails at start on %j',
    (value) => {
      expect(() => read({ BOT_GAMES_ADMIN_IDS: value })).toThrow(/ADMIN_IDS/);
    },
  );
});

describe('BOT_<ID>_ADMIN_URL', () => {
  it('accepts an https URL', () => {
    const url = 'https://example.com/apps/admin/';
    expect(read({ BOT_GAMES_ADMIN_URL: url }).ADMIN_URL).toBe(url);
  });

  it('rejects anything else', () => {
    expect(() => read({ BOT_GAMES_ADMIN_URL: 'http://example.com/apps/admin/' })).toThrow(
      /ADMIN_URL/,
    );
    expect(() => read({ BOT_GAMES_ADMIN_URL: 'not a url' })).toThrow(/ADMIN_URL/);
  });
});
