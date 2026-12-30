import { describe, expect, it, vi } from 'vitest';
import { announcedGames, availableGames } from './catalog';
import { botCommands, syncCommands } from './commands';

const MINIAPP_URL = 'https://t.me/test_bot/games';
const names = (list: { command: string }[]) => list.map((c) => c.command);

describe('commands menu', () => {
  it('lists every game in private and in groups, in the catalog order', () => {
    const commands = botCommands(availableGames({ MINIAPP_URL }));
    const games = [
      'three',
      'four',
      'walls',
      'wallsrace',
      'rps',
      'boxes',
      'fleet',
      'caps',
      'sumo',
      'golf',
      'chess',
      'five',
    ];
    expect(names(commands.private)).toEqual(['start', 'help', ...games]);
    expect(names(commands.groups)).toEqual([...games, 'help']);
    expect(commands.private[2]).toEqual({
      command: 'three',
      description: 'Tic-tac-toe in the chat',
    });
    expect(commands.private[3]).toEqual({
      command: 'four',
      description: 'Four in a row in the Mini App',
    });
  });

  it('leaves out the Mini App games when there is no Mini App', () => {
    const commands = botCommands(availableGames({ MINIAPP_URL: undefined }));
    expect(names(commands.groups)).toEqual(['three', 'rps', 'help']);
  });

  it('keeps aliases and /ping out, within Telegram limits', () => {
    const { private: inPrivate, groups } = botCommands(availableGames({ MINIAPP_URL }));
    for (const { command, description } of [...inPrivate, ...groups]) {
      expect(command).toMatch(/^[a-z0-9_]{1,32}$/);
      expect(description.length).toBeGreaterThan(0);
      expect(description.length).toBeLessThanOrEqual(256);
    }
    expect(names(inPrivate)).not.toContain('play');
    expect(names(inPrivate)).not.toContain('ping');
  });

  it('lists only the announced games, in the catalog order', () => {
    const commands = botCommands(announcedGames({ MINIAPP_URL, ANNOUNCED: ['four', 'rps'] }));
    expect(names(commands.private)).toEqual(['start', 'help', 'four', 'rps']);
    expect(names(commands.groups)).toEqual(['four', 'rps', 'help']);
  });

  it('lists every game when nothing is announced', () => {
    expect(announcedGames({ MINIAPP_URL })).toEqual(availableGames({ MINIAPP_URL }));
  });

  it('leaves out an announced Mini App game when there is no Mini App', () => {
    const games = announcedGames({ MINIAPP_URL: undefined, ANNOUNCED: ['rps', 'walls'] });
    expect(games.map((game) => game.command)).toEqual(['rps']);
  });

  it('refuses an announced command that is not a game, aliases included', () => {
    for (const command of ['petanque', 'play']) {
      expect(() => announcedGames({ MINIAPP_URL, ANNOUNCED: ['rps', command] })).toThrow(
        new RegExp(`unknown games \\(${command}\\)`),
      );
    }
  });

  it('publishes one list for private chats and one for groups', async () => {
    const setMyCommands = vi.fn().mockResolvedValue(true);
    const games = availableGames({ MINIAPP_URL });
    await syncCommands({ setMyCommands }, games);
    const commands = botCommands(games);
    expect(setMyCommands.mock.calls).toEqual([
      [commands.private, { scope: { type: 'all_private_chats' } }],
      [commands.groups, { scope: { type: 'all_group_chats' } }],
    ]);
  });
});
