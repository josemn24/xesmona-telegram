// The bot's commands menu (what Telegram lists after "/"), built from the games announced here
// (ADR 0025) and published by the server on start: BotFather's /setcommands is not used, so it
// can't drift. Aliases (/play), /ping and the games not announced still work but stay out of it.
import type { Api } from 'grammy';
import type { BotCommand } from 'grammy/types';
import { HELP_DESCRIPTION, START_DESCRIPTION, commandDescription } from './games/texts';

type Listed = Parameters<typeof commandDescription>[0];

export interface BotCommands {
  private: BotCommand[];
  groups: BotCommand[];
}

export function botCommands(games: readonly Listed[]): BotCommands {
  const gameCommands = games.map((game) => ({
    command: game.command,
    description: commandDescription(game),
  }));
  const help = { command: 'help', description: HELP_DESCRIPTION };
  return {
    private: [{ command: 'start', description: START_DESCRIPTION }, help, ...gameCommands],
    groups: [...gameCommands, help],
  };
}

/** Publishes the menu for private chats and for groups. */
export async function syncCommands(
  api: Pick<Api, 'setMyCommands'>,
  games: readonly Listed[],
): Promise<void> {
  const commands = botCommands(games);
  await api.setMyCommands(commands.private, { scope: { type: 'all_private_chats' } });
  await api.setMyCommands(commands.groups, { scope: { type: 'all_group_chats' } });
}
