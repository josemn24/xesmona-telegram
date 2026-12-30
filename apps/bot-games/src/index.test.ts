// The bot's onboarding handlers (/start, /help, the group welcome, the private fallback and the
// inline results), with a stubbed Telegram API and no database: only the inline query writes to
// it, the user's name, which a stub accepts.
import type { BotEnv, Db } from '@xesmona/contracts';
import { Bot } from 'grammy';
import type { Update, UserFromGetMe } from 'grammy/types';
import { describe, expect, it } from 'vitest';
import { botCommands } from './commands';
import { availableGames } from './catalog';
import { gamesBot } from './index';

const MINIAPP_URL = 'https://t.me/test_bot/games';
const botInfo = { id: 1, is_bot: true, first_name: 'Bot', username: 'test_bot' } as UserFromGetMe;
const ADA = { id: 2, is_bot: false as const, first_name: 'Ada' };
const PRIVATE = { id: 2, type: 'private' as const, first_name: 'Ada' };
const GROUP = { id: -3, type: 'group' as const, title: 'Test' };

type Call = { method: string; payload: Record<string, unknown> };

function harness(config: Partial<BotEnv> = {}) {
  const bot = new Bot('123:test', { botInfo });
  const calls: Call[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    const result = { message_id: 1, date: 0, chat: PRIVATE, text: 'sent' };
    return { ok: true, result } as unknown as Awaited<ReturnType<typeof _prev>>;
  });
  // `rpc` records the games created; it returns none, so posting an invitation stops there.
  const rpcs: { name: string; args: Record<string, unknown> }[] = [];
  const db = {
    from: () => ({ upsert: async () => ({ error: null }) }),
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcs.push({ name, args });
      return { data: null, error: null };
    },
  } as unknown as Db;
  gamesBot.setup(bot, { TOKEN: '123:test', MINIAPP_URL, ...config }, { db });
  const payloads = (method: string) =>
    calls.filter((c) => c.method === method).map((c) => c.payload);
  const sent = () => payloads('sendMessage');
  return { bot, sent, payloads, rpcs };
}

let updateId = 1;

function message(chat: typeof PRIVATE | typeof GROUP, text: string, extra = {}): Update {
  const entities = text.startsWith('/')
    ? [{ type: 'bot_command' as const, offset: 0, length: text.split(' ')[0]!.length }]
    : undefined;
  return {
    update_id: updateId++,
    message: {
      message_id: 1,
      date: 0,
      chat,
      from: ADA,
      text,
      ...(entities && { entities }),
      ...extra,
    },
  } as Update;
}

function membership(chat: typeof PRIVATE | typeof GROUP, from: string, to: string): Update {
  const member = (status: string) => ({ status, user: botInfo });
  return {
    update_id: updateId++,
    my_chat_member: {
      chat,
      from: ADA,
      date: 0,
      old_chat_member: member(from),
      new_chat_member: member(to),
    },
  } as Update;
}

/** Every button's url, in order. */
const urls = (payload: Record<string, unknown> | undefined) =>
  (payload?.reply_markup as { inline_keyboard: { url?: string }[][] } | undefined)?.inline_keyboard
    .flat()
    .map((b) => b.url);

describe('/start and /help', () => {
  it('/start in private offers the Mini App and adding the bot to a group', async () => {
    const { bot, sent } = harness();
    await bot.handleUpdate(message(PRIVATE, '/start'));
    const [reply] = sent();
    expect(reply?.text).toContain('/help');
    expect(urls(reply)).toEqual([MINIAPP_URL, 'https://t.me/test_bot?startgroup=true']);
  });

  it('/start in a group has no "Add to group"', async () => {
    const { bot, sent } = harness();
    await bot.handleUpdate(message(GROUP, '/start'));
    expect(urls(sent()[0])).toEqual([MINIAPP_URL]);
  });

  it('/help explains every way to play', async () => {
    const { bot, sent } = harness();
    await bot.handleUpdate(message(GROUP, '/help'));
    const text = String(sent()[0]?.text);
    expect(text).toContain('/three, /four');
    expect(text).toContain('@test_bot');
    expect(text).toContain('/caps');
    expect(text).not.toContain('Cap Football needs two players.');
    expect(text).toContain('Play vs bot');
    expect(text).toContain('Competitive');
  });
});

describe('group welcome', () => {
  it.each([
    ['left', 'member'],
    ['kicked', 'administrator'],
  ])('is sent when the bot goes from %s to %s', async (from, to) => {
    const { bot, sent } = harness();
    await bot.handleUpdate(membership(GROUP, from, to));
    expect(sent()).toEqual([
      expect.objectContaining({ chat_id: GROUP.id, text: expect.stringContaining('/four') }),
    ]);
  });

  it('is not sent on a change of rights, on leaving or in private', async () => {
    const { bot, sent } = harness();
    await bot.handleUpdate(membership(GROUP, 'member', 'administrator'));
    await bot.handleUpdate(membership(GROUP, 'member', 'left'));
    await bot.handleUpdate(membership(PRIVATE, 'kicked', 'member'));
    expect(sent()).toEqual([]);
  });
});

describe('private fallback', () => {
  it.each(['hola', '/unknown'])('answers "%s" with a pointer to /help', async (text) => {
    const { bot, sent } = harness();
    await bot.handleUpdate(message(PRIVATE, text));
    expect(sent()).toEqual([
      expect.objectContaining({ text: 'I play games in chats. Send /help to see how.' }),
    ]);
  });

  it('stays quiet on known commands, inline invitations and groups', async () => {
    const { bot, sent } = harness();
    await bot.handleUpdate(message(PRIVATE, '/ping'));
    await bot.handleUpdate(message(PRIVATE, 'Ada wants to play', { via_bot: botInfo }));
    await bot.handleUpdate(message(GROUP, 'hola'));
    expect(sent().map((p) => p.text)).toEqual(['pong 🏓']);
  });
});

describe('/admin', () => {
  const ADMIN_URL = 'https://example.com/apps/admin/';
  const FALLBACK = 'I play games in chats. Send /help to see how.';

  it('offers the metrics panel to an admin in private, as a web_app button', async () => {
    const { bot, sent } = harness({ ADMIN_IDS: new Set([ADA.id]), ADMIN_URL });
    await bot.handleUpdate(message(PRIVATE, '/admin'));
    const [reply] = sent();
    expect(sent()).toHaveLength(1);
    expect(reply?.reply_markup).toEqual({
      inline_keyboard: [[{ text: '📊 Open metrics', web_app: { url: ADMIN_URL } }]],
    });
  });

  it('is an unknown command for anyone else, or without the URL', async () => {
    for (const config of [
      { ADMIN_IDS: new Set([999]), ADMIN_URL },
      { ADMIN_IDS: new Set([ADA.id]) },
      { ADMIN_URL },
    ]) {
      const { bot, sent } = harness(config);
      await bot.handleUpdate(message(PRIVATE, '/admin'));
      expect(sent().map((p) => p.text)).toEqual([FALLBACK]);
    }
  });

  it('says nothing in a group, even to an admin', async () => {
    const { bot, sent } = harness({ ADMIN_IDS: new Set([ADA.id]), ADMIN_URL });
    await bot.handleUpdate(message(GROUP, '/admin'));
    expect(sent()).toEqual([]);
  });

  it('stays out of the commands menu', () => {
    const commands = botCommands(availableGames({ MINIAPP_URL }));
    const names = [...commands.private, ...commands.groups].map((c) => c.command);
    expect(names).not.toContain('admin');
  });
});

describe('inline results', () => {
  const query = (text: string): Update =>
    ({
      update_id: updateId++,
      inline_query: { id: '1', from: ADA, query: text, offset: '', chat_type: 'sender' },
    }) as Update;

  /** The titles of the inline answer to `text`. */
  async function titles(text: string, config: Partial<BotEnv> = {}) {
    const { bot, payloads } = harness(config);
    await bot.handleUpdate(query(text));
    const [answer] = payloads('answerInlineQuery');
    return (answer?.results as { title: string }[]).map((r) => r.title);
  }

  it('offers every game for an empty query', async () => {
    expect(await titles('')).toHaveLength(12);
  });

  it('offers only the games the text asks for', async () => {
    expect(await titles('wall')).toEqual(['Walls', 'Wall Race']);
    expect(await titles('three')).toEqual(['Tic-tac-toe']);
    expect(await titles('caps')).toEqual(['Cap Football']);
    expect(await titles('sumo')).toEqual(['Cap Sumo']);
    expect(await titles('golf')).toEqual(['Cap Golf']);
    expect(await titles('chess')).toEqual(['Chess']);
    expect(await titles('five')).toEqual(['Five in a row']);
  });

  it('offers every game when the text matches none', async () => {
    expect(await titles('petanque')).toHaveLength(12);
  });

  describe('with some games announced', () => {
    const ANNOUNCED = ['rps', 'three'];

    it('offers only the announced games, for any text that matches none', async () => {
      for (const text of ['', 'petanque', 'wall', 'flee']) {
        expect(await titles(text, { ANNOUNCED })).toEqual(['Tic-tac-toe', 'Rock, paper, scissors']);
      }
    });

    it('offers a game that is not announced when the text is exactly its command', async () => {
      expect(await titles('fleet', { ANNOUNCED })).toEqual(['Sink the Fleet']);
      expect(await titles(' /Walls ', { ANNOUNCED })).toEqual(['Walls']);
      expect(await titles('wallsrace', { ANNOUNCED })).toEqual(['Wall Race']);
    });
  });
});

describe('games not announced (ADR 0025)', () => {
  const ANNOUNCED = ['rps'];
  const HIDDEN = [
    '/three',
    '/four',
    '/walls',
    '/wallsrace',
    '/boxes',
    '/fleet',
    '/caps',
    '/sumo',
    '/golf',
    '/chess',
    '/five',
  ];
  const mentionsHidden = (text: string) =>
    HIDDEN.some((command) => new RegExp(`${command}\\b`).test(text));

  it('stay out of /start, /help and the group welcome', async () => {
    const { bot, sent } = harness({ ANNOUNCED });
    await bot.handleUpdate(message(PRIVATE, '/start'));
    await bot.handleUpdate(message(GROUP, '/help'));
    await bot.handleUpdate(membership(GROUP, 'left', 'member'));
    const texts = sent().map((p) => String(p.text));
    expect(texts).toHaveLength(3);
    for (const text of texts) {
      expect(text).toContain('/rps');
      expect(mentionsHidden(text)).toBe(false);
      expect(text).not.toContain('turn reminders');
      expect(text).not.toContain("I'll tell players");
    }
  });

  it('name only announced Mini App games in the turn reminders line', async () => {
    const { bot, sent } = harness({ ANNOUNCED: ['rps', 'fleet'] });
    await bot.handleUpdate(message(PRIVATE, '/start'));
    expect(String(sent()[0]?.text)).toContain('start a game with its command (/fleet)');
  });

  it('are still played by their command', async () => {
    const { bot, rpcs } = harness({ ANNOUNCED });
    // The stubbed database creates no game, so the handler fails after asking for one.
    await bot.handleUpdate(message(GROUP, '/fleet')).catch(() => undefined);
    expect(rpcs).toEqual([
      expect.objectContaining({
        name: 'create_game',
        args: expect.objectContaining({ p_game_type: 'fleet' }),
      }),
    ]);
  });
});
