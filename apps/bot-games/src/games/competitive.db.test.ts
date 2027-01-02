// The competitive mode in the chat (ADR 0019), end to end with a stubbed Telegram API: the toggle
// on a group invitation, joining into the lobby, the start and the end of the game, and no
// rematch. Runs against the local Supabase (`pnpm db:start`); skipped when it isn't configured.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import type { Database, Db } from '@xesmona/contracts';
import type { TurnState } from '@xesmona/games';
import { gameIdToHex } from '@xesmona/games/api';
import { walls, type State } from '@xesmona/games/walls';
import { Bot } from 'grammy';
import type { InlineKeyboardMarkup, Update, UserFromGetMe } from 'grammy/types';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { wallsGame } from '../walls/game';
import { registerInvitations } from './invitations';
import { chatView } from './views';
import type { Game } from './model';
import { findGame, flagGame, readyGame, upsertUser } from './store';

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;

// Ids far from real Telegram ids, removed after the run.
const ADA = { id: 9_000_000_071, is_bot: false as const, first_name: 'Ada' };
const BEN = { id: 9_000_000_072, is_bot: false as const, first_name: 'Ben' };
const GROUP = { id: -9_000_000_071, type: 'group' as const, title: 'Test' };
const PRIVATE = { id: ADA.id, type: 'private' as const, first_name: 'Ada' };
const MINIAPP_URL = 'https://t.me/test_bot/games';

const botInfo = { id: 1, is_bot: true, first_name: 'Bot', username: 'test_bot' } as UserFromGetMe;

let nextUpdateId = 1;
let nextMessageId = 1_000 + Math.floor(Math.random() * 1_000_000);

type Chat = typeof GROUP | typeof PRIVATE;

const command = (from: typeof ADA, text: string, chat: Chat = GROUP) =>
  ({
    update_id: nextUpdateId++,
    message: {
      message_id: nextMessageId++,
      date: 0,
      chat,
      from,
      text,
      entities: [{ type: 'bot_command', offset: 0, length: text.length }],
    },
  }) as Update;

const tap = (from: typeof ADA, data: string, messageId: number) =>
  ({
    update_id: nextUpdateId++,
    callback_query: {
      id: String(nextUpdateId),
      from,
      chat_instance: '1',
      data,
      message: { message_id: messageId, date: 0, chat: GROUP, text: 'game' },
    },
  }) as Update;

type Call = { method: string; payload: Record<string, unknown> };

/** Every button's text, row by row flattened. */
const labels = (payload: Record<string, unknown>) =>
  (payload.reply_markup as InlineKeyboardMarkup).inline_keyboard.flat().map((b) => b.text);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe.skipIf(!url || !key)('competitive mode in the chat (local database)', () => {
  let db: Db;
  const created: string[] = [];
  beforeAll(async () => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
    for (const user of [ADA, BEN]) await upsertUser(db, user);
    // No outage to compensate by accident (ADR 0019): the tick ran just now.
    await db
      .from('clock_heartbeat')
      .update({ last_tick_at: new Date().toISOString() })
      .eq('id', true);
  });
  afterAll(async () => {
    await db.from('games').delete().in('id', created);
    await db.from('telegram_users').delete().in('id', [ADA.id, BEN.id]);
  });

  function harness() {
    const bot = new Bot('123:test', { botInfo });
    const calls: Call[] = [];
    bot.api.config.use(async (prev, method, payload) => {
      calls.push({ method, payload: payload as Record<string, unknown> });
      const result =
        method === 'sendMessage'
          ? {
              message_id: nextMessageId++,
              date: 0,
              chat: { id: (payload as { chat_id: number }).chat_id },
              text: 'sent',
            }
          : true;
      return { ok: true, result } as unknown as Awaited<ReturnType<typeof prev>>;
    });
    registerInvitations(bot, db, 'games', wallsGame, MINIAPP_URL);
    const last = (method: string) => calls.filter((c) => c.method === method).at(-1)?.payload;
    return { bot, calls, last };
  }

  /** The newest Walls game Ada created in `chat`, by its posted message. */
  async function gameOfMessage(chatId: number, messageId: number): Promise<Game<State>> {
    const { data } = await db
      .from('games')
      .select('id')
      .eq('chat_id', chatId)
      .eq('message_id', messageId)
      .single();
    if (!data) throw new Error('no game');
    created.push(data.id);
    const game = await findGame<State>(db, walls.type, data.id);
    if (!game) throw new Error('no game');
    return game;
  }

  async function posted(chat: Chat = GROUP) {
    const h = harness();
    const before = nextMessageId;
    await h.bot.handleUpdate(command(ADA, '/walls', chat));
    // The reply got the first message id handed out after the command's own.
    const messageId = before + 1;
    return { ...h, messageId, game: await gameOfMessage(chat.id, messageId) };
  }

  const toggleData = (game: Game<unknown>) => `wlc:${gameIdToHex(game.id)}:${game.version}`;

  it('offers the toggle in a group only', async () => {
    const group = await posted();
    expect(labels(group.last('sendMessage') ?? {})).toEqual([
      '✋ Join',
      '🤖 Play vs bot',
      '⏱ Competitive',
    ]);
    const privateChat = await posted(PRIVATE);
    expect(labels(privateChat.last('sendMessage') ?? {})).toEqual(['✋ Join', '🤖 Play vs bot']);
  });

  it('lets only the creator switch, and switches back', async () => {
    const { bot, last, messageId, game } = await posted();

    await bot.handleUpdate(tap(BEN, toggleData(game), messageId));
    expect(last('answerCallbackQuery')).toMatchObject({ show_alert: true });

    await bot.handleUpdate(tap(ADA, toggleData(game), messageId));
    const edit = last('editMessageText') ?? {};
    expect(edit.text).toContain('⏱ Competitive · 3+2');
    expect(labels(edit)).toContain('⏱ Casual');

    // The old button is stale now; the new one switches back.
    await bot.handleUpdate(tap(ADA, toggleData(game), messageId));
    expect(last('answerCallbackQuery')).toMatchObject({ text: 'The game changed, try again.' });
    const competitive = await gameOfMessage(GROUP.id, messageId);
    await bot.handleUpdate(tap(ADA, toggleData(competitive), messageId));
    expect(labels(last('editMessageText') ?? {})).toContain('⏱ Competitive');
    expect((await gameOfMessage(GROUP.id, messageId)).clock).toBeNull();
  });

  it('joins into the lobby, starts, ends on time and has no rematch', async () => {
    const { bot, last, messageId, game } = await posted();
    await bot.handleUpdate(tap(ADA, toggleData(game), messageId));
    const competitive = await gameOfMessage(GROUP.id, messageId);

    await bot.handleUpdate(
      tap(BEN, `wlj:${gameIdToHex(game.id)}:${competitive.version}`, messageId),
    );
    const lobbyEdit = last('editMessageText') ?? {};
    expect(lobbyEdit.text).toBe(
      'Walls · ⏱ Competitive · 3+2\nAda vs Ben\n\nWaiting for both players to be ready · 2 min',
    );
    expect(labels(lobbyEdit)).toEqual(['🎮 Open game']);

    const lobby = await gameOfMessage(GROUP.id, messageId);
    expect(lobby.status).toBe('lobby');
    const view = chatView<TurnState>(wallsGame, MINIAPP_URL);
    if (!view) throw new Error('no view');
    const started = await readyGame(db, await readyGame(db, lobby, 0, 0), 1, 0);
    expect(view(started).text).toMatch(
      /The game is on: open it to play\.\n\n⏱ Competitive · 3\+2$/,
    );

    // Ada's clock ran out.
    await db
      .from('games')
      .update({ clock_since: new Date(Date.now() - 10 * 60_000).toISOString() })
      .eq('id', game.id);
    const flagged = await flagGame(db, await gameOfMessage(GROUP.id, messageId));
    if (!flagged) throw new Error('not flagged');
    const end = view(flagged);
    expect(end.text).toMatch(/Ben won on time\.\nStart another with \/walls\.$/);
    expect(end.keyboard.inline_keyboard.flat().map((b: { text: string }) => b.text)).toEqual([
      '🎮 See the board',
    ]);

    await bot.handleUpdate(tap(ADA, `wlr:${gameIdToHex(game.id)}:${flagged.version}`, messageId));
    expect(last('answerCallbackQuery')).toMatchObject({
      text: 'Competitive games have no rematch: send the command again for a new one.',
    });
  });
});
