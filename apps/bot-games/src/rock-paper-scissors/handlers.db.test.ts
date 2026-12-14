// Rock, paper, scissors handlers end to end, with a stubbed Telegram API. Runs against the local
// Supabase (`pnpm db:start`) and is skipped when it isn't configured.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import type { Database, Db } from '@xesmona/contracts';
import { gameIdFromHex, gameIdToHex } from '@xesmona/games/api';
import {
  initialState,
  rockPaperScissors,
  type Hand,
  type State,
} from '@xesmona/games/rock-paper-scissors';
import { Bot } from 'grammy';
import type { Update, UserFromGetMe } from 'grammy/types';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerInvitations } from '../games/invitations';
import { clearCooldowns } from '../games/render';
import type { Game as AnyGame } from '../games/model';
import { createGame, findGame, upsertUser } from '../games/store';
import { rockPaperScissorsGame } from './game';
import { throwText } from './text';

type Game = AnyGame<State>;

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;

// Ids far from real Telegram ids, removed after the run.
const ADA = { id: 9_000_000_061, is_bot: false as const, first_name: 'Ada' };
const BEN = { id: 9_000_000_062, is_bot: false as const, first_name: 'Ben' };
const EVE = { id: 9_000_000_063, is_bot: false as const, first_name: 'Eve' };
const CHAT = { id: -9_000_000_061, type: 'group' as const, title: 'Test' };

const botInfo = { id: 1, is_bot: true, first_name: 'Bot', username: 'test_bot' } as UserFromGetMe;
const HAND_INDEX: Record<Hand, number> = { rock: 0, paper: 1, scissors: 2 };

let nextUpdateId = 1;
// Message ids for this run, so leftovers of an aborted run can't collide.
let nextMessageId = 1_000 + Math.floor(Math.random() * 1_000_000);

const command = (from: typeof ADA, text: string) =>
  ({
    update_id: nextUpdateId++,
    message: {
      message_id: nextMessageId++,
      date: 0,
      chat: CHAT,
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
      message: { message_id: messageId, date: 0, chat: CHAT, text: 'game' },
    },
  }) as Update;

type Call = { method: string; payload: Record<string, unknown> };

/** The bot with rock, paper, scissors registered and every Telegram call recorded. */
function harness(db: Db) {
  const bot = new Bot('123:test', { botInfo });
  const calls: Call[] = [];
  bot.api.config.use(async (prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    const result =
      method === 'sendMessage'
        ? { message_id: nextMessageId++, date: 0, chat: CHAT, text: 'sent' }
        : true;
    return { ok: true, result } as unknown as Awaited<ReturnType<typeof prev>>;
  });
  registerInvitations(bot, db, 'games', rockPaperScissorsGame, undefined);
  const answers = () =>
    calls.filter((c) => c.method === 'answerCallbackQuery').map((c) => c.payload.text);
  return { bot, calls: (method: string) => calls.filter((c) => c.method === method), answers };
}

beforeEach(() => {
  vi.restoreAllMocks();
  clearCooldowns();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe.skipIf(!url || !key)('rock, paper, scissors handlers (local database)', () => {
  // Created in a hook: `skipIf` still runs this callback, and createClient throws without a URL.
  let db: Db;
  beforeAll(async () => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
    for (const user of [ADA, BEN, EVE]) await upsertUser(db, user);
  });
  const created: string[] = [];

  afterAll(async () => {
    await db.from('games').delete().in('id', created);
    await db.from('telegram_users').delete().in('id', [ADA.id, BEN.id, EVE.id]);
  });

  /** A two-player game in progress, shown in a chat message. */
  async function playing(): Promise<{ game: Game; messageId: number }> {
    const game = await createGame(db, {
      statePublic: false,
      botId: 'games',
      gameType: rockPaperScissors.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'pvp',
      state: initialState(0),
      players: [
        { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
        { seat: 1, kind: 'human', telegramUserId: BEN.id, displayName: 'Ben' },
      ],
    });
    if (!game) throw new Error('no game');
    created.push(game.id);
    const messageId = nextMessageId++;
    await db.rpc('attach_message', {
      p_game_id: game.id,
      p_chat_id: CHAT.id,
      p_message_id: messageId,
    });
    return { game, messageId };
  }

  const handData = (game: Game, hand: Hand, attempt = 0) =>
    `rpm:${gameIdToHex(game.id)}:${HAND_INDEX[hand]}:${attempt}`;
  const load = async (game: Game) => {
    const found = await findGame<State>(db, rockPaperScissors.type, game.id);
    if (!found) throw new Error('no game');
    return found;
  };

  it('hides the first hand, then reveals both and the winner', async () => {
    const { game, messageId } = await playing();
    const { bot, calls, answers } = harness(db);

    await bot.handleUpdate(tap(ADA, handData(game, 'rock'), messageId));
    expect(answers()).toEqual(['You chose ✊']);
    const shown = calls('editMessageText')[0]?.payload.text as string;
    expect(shown).toBe('✊✋✌️ Ada vs Ben\n\n✅ Ada\n⏳ Ben');
    expect(shown.replace('✊✋✌️', '')).not.toContain('✊');

    await bot.handleUpdate(tap(BEN, handData(game, 'scissors'), messageId));
    const over = await load(game);
    expect(over).toMatchObject({ status: 'finished', result: 'win', winnerSeat: 0 });
    expect(throwText(over)).toBe('✊✋✌️ Ada vs Ben\n\nAda ✊ vs ✌️ Ben\nAda wins! 🎉');
  });

  it('starts a new throw on a tie and refuses taps from the old one', async () => {
    const { game, messageId } = await playing();
    const { bot, answers } = harness(db);
    await bot.handleUpdate(tap(ADA, handData(game, 'paper'), messageId));
    await bot.handleUpdate(tap(BEN, handData(game, 'paper'), messageId));

    const tied = await load(game);
    expect(tied.status).toBe('playing');
    expect(tied.state).toMatchObject({ hands: [null, null], tie: 'paper', attempt: 1 });
    expect(throwText(tied)).toContain('Tie! Both chose ✋. Choose again.');

    await bot.handleUpdate(tap(ADA, handData(game, 'rock', 0), messageId));
    expect(answers().at(-1)).toBe('It was a tie: choose again.');
    await bot.handleUpdate(tap(ADA, handData(game, 'rock', 1), messageId));
    await bot.handleUpdate(tap(BEN, handData(game, 'paper', 1), messageId));
    expect(await load(game)).toMatchObject({ status: 'finished', winnerSeat: 1 });
  });

  it('lands both hands when the players tap at the same time', async () => {
    const { game, messageId } = await playing();
    const { bot } = harness(db);
    await Promise.all([
      bot.handleUpdate(tap(ADA, handData(game, 'scissors'), messageId)),
      bot.handleUpdate(tap(BEN, handData(game, 'paper'), messageId)),
    ]);
    const over = await load(game);
    expect(over.state.hands).toEqual(['scissors', 'paper']);
    expect(over).toMatchObject({ status: 'finished', winnerSeat: 0 });
  });

  it('refuses a second choice and taps from outsiders', async () => {
    const { game, messageId } = await playing();
    const { bot, calls, answers } = harness(db);
    await bot.handleUpdate(tap(ADA, handData(game, 'rock'), messageId));
    await bot.handleUpdate(tap(ADA, handData(game, 'paper'), messageId));
    expect(answers().at(-1)).toBe('You already chose.');
    await bot.handleUpdate(tap(EVE, handData(game, 'paper'), messageId));
    expect(calls('answerCallbackQuery').at(-1)?.payload).toMatchObject({ show_alert: true });
    expect((await load(game)).state.hands).toEqual(['rock', null]);
  });

  it('starts vs bot without a level picker, then offers a rematch', async () => {
    const { bot, calls } = harness(db);
    await bot.handleUpdate(command(ADA, '/rps'));
    const markup = calls('sendMessage')[0]?.payload.reply_markup as {
      inline_keyboard: { callback_data: string }[][];
    };
    const vsBot = markup.inline_keyboard[0]?.[1]?.callback_data ?? '';
    expect(vsBot).toMatch(/^rpb:/);
    const id = gameIdFromHex(vsBot.split(':')[1] ?? '');
    created.push(id);
    const posted = nextMessageId - 1;

    await bot.handleUpdate(tap(ADA, vsBot, posted));
    const started = await findGame<State>(db, rockPaperScissors.type, id);
    if (!started) throw new Error('no game');
    expect(started).toMatchObject({ status: 'playing', mode: 'vs_bot', botLevel: 'easy' });

    // The bot picks rock (rng 0), so paper wins.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    await bot.handleUpdate(tap(ADA, handData(started, 'paper'), posted));
    const over = await load(started);
    expect(over.state.hands).toEqual(['paper', 'rock']);
    expect(over).toMatchObject({ status: 'finished', winnerSeat: 0 });

    await bot.handleUpdate(tap(ADA, `rpr:${gameIdToHex(id)}:${over.version}`, posted));
    const rematch = await load(started);
    expect(rematch).toMatchObject({ status: 'playing', round: 1 });
    expect(rematch.state.hands).toEqual([null, null]);
  });
});
