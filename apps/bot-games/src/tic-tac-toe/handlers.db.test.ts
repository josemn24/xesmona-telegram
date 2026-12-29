// Tic-tac-toe handlers end to end, with a stubbed Telegram API. The database tests run against
// the local Supabase (`pnpm db:start`) and are skipped when it isn't configured.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import type { Database, Db } from '@xesmona/contracts';
import { gameIdFromHex, gameIdToHex } from '@xesmona/games/api';
import { initialState, startingSeat, ticTacToe, type State } from '@xesmona/games/tic-tac-toe';
import { Bot, GrammyError } from 'grammy';
import type { Update, UserFromGetMe } from 'grammy/types';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerInvitations } from '../games/invitations';
import { markRendered } from '../games/store';
import type { Game as AnyGame } from '../games/model';
import { createGame, findGame, saveGame, upsertUser } from '../games/store';
import { ticTacToeGame } from './game';

type Game = AnyGame<State>;

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;

// Ids far from real Telegram ids, removed after the run.
const ADA = { id: 9_000_000_051, is_bot: false as const, first_name: 'Ada' };
const BEN = { id: 9_000_000_052, is_bot: false as const, first_name: 'Ben' };
const CHAT = { id: -9_000_000_051, type: 'group' as const, title: 'Test' };

// Only what the handlers read; the full getMe shape grows with every Bot API release.
const botInfo = { id: 1, is_bot: true, first_name: 'Bot', username: 'test_bot' } as UserFromGetMe;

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

function tooOld(method: string): never {
  const description = 'Bad Request: query is too old and response timeout expired';
  throw new GrammyError(
    `Call to '${method}' failed!`,
    { ok: false, error_code: 400, description },
    method,
    {},
  );
}

/** The bot with tic-tac-toe registered and every Telegram call recorded; `fail` makes some throw. */
function harness(db: Db, fail: string[] = []) {
  const bot = new Bot('123:test', { botInfo });
  const calls: Call[] = [];
  bot.api.config.use(async (prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    if (fail.includes(method)) tooOld(method);
    const result =
      method === 'sendMessage'
        ? { message_id: nextMessageId++, date: 0, chat: CHAT, text: 'sent' }
        : true;
    return { ok: true, result } as unknown as Awaited<ReturnType<typeof prev>>;
  });
  registerInvitations(bot, db, 'games', ticTacToeGame, undefined);
  return { bot, calls: (method: string) => calls.filter((c) => c.method === method) };
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('/three without a database', () => {
  it.each(['/three', '/play'])(
    '%s tells the user when the game cannot be created',
    async (text) => {
      const down = {
        from: () => {
          throw new Error('database down');
        },
      } as unknown as Db;
      const { bot, calls } = harness(down);
      await expect(bot.handleUpdate(command(ADA, text))).rejects.toThrow('database down');
      expect(calls('sendMessage').map((c) => c.payload.text)).toEqual([
        'Something went wrong, try again.',
      ]);
    },
  );
});

describe.skipIf(!url || !key)('tic-tac-toe handlers (local database)', () => {
  // Created in a hook: `skipIf` still runs this callback, and createClient throws without a URL.
  let db: Db;
  beforeAll(async () => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
    for (const user of [ADA, BEN]) await upsertUser(db, user);
  });
  const created: string[] = [];

  afterAll(async () => {
    await db.from('games').delete().in('id', created);
    await db.from('telegram_users').delete().in('id', [ADA.id, BEN.id]);
  });

  /** A two-player game in progress, shown in a chat message. */
  async function playing(): Promise<{ game: Game; messageId: number }> {
    const game = await createGame(db, {
      statePublic: false,
      botId: 'games',
      gameType: ticTacToe.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'pvp',
      state: initialState(startingSeat(0)),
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
    const attached = await findGame<State>(db, ticTacToe.type, game.id);
    if (!attached) throw new Error('no game');
    return { game: attached, messageId };
  }

  const mover = (game: Game) => (game.state.turn === 0 ? ADA : BEN);
  const moveData = (game: Game, cell: number) =>
    `ttt:${gameIdToHex(game.id)}:${cell}:${game.version}`;

  /** A move saved without rendering, as when a handler stopped before its render. */
  async function moveWithoutRender(game: Game, cell: number): Promise<Game> {
    const saved = await saveGame<State>(db, game, {
      statePublic: false,
      state: {
        cells: game.state.cells.map((c, i) => (i === cell ? game.state.turn : c)),
        turn: game.state.turn === 0 ? 1 : 0,
      },
      status: 'playing',
      round: 0,
      moves: [{ seat: game.state.turn, move: ticTacToe.encodeMove(cell) }],
    });
    if (!saved) throw new Error('stale');
    return saved;
  }

  const pendingRenders = async (gameId: string) =>
    (await db.from('message_renders').select('game_id').eq('game_id', gameId)).data ?? [];

  it('renders a move even when answering the callback fails', async () => {
    const { game, messageId } = await playing();
    const { bot, calls } = harness(db, ['answerCallbackQuery']);
    await bot.handleUpdate(tap(mover(game), moveData(game, 4), messageId));

    expect(calls('editMessageText')).toHaveLength(1);
    expect(calls('editMessageText')[0]?.payload).toMatchObject({
      chat_id: CHAT.id,
      message_id: messageId,
    });
    const after = await findGame<State>(db, ticTacToe.type, game.id);
    expect(after?.version).toBe(game.version + 1);
    expect(after?.renderedVersion).toBe(game.version + 1);
  });

  it('queues a redraw when a stale tap finds the message behind the game', async () => {
    const { game, messageId } = await playing();
    await moveWithoutRender(game, 0);
    const { bot, calls } = harness(db);
    // The message still shows the old version, so its buttons carry it.
    await bot.handleUpdate(tap(mover(game), moveData(game, 4), messageId));

    expect(calls('answerCallbackQuery')[0]?.payload.text).toBe('The board changed, try again.');
    expect(calls('editMessageText')).toHaveLength(0);
    expect(await pendingRenders(game.id)).toHaveLength(1);
  });

  it('does not queue a redraw when the message is up to date', async () => {
    const { game, messageId } = await playing();
    const moved = await moveWithoutRender(game, 0);
    await markRendered(db, moved.id, moved.version);
    const { bot, calls } = harness(db);
    await bot.handleUpdate(tap(mover(game), moveData(game, 4), messageId));

    expect(calls('answerCallbackQuery')[0]?.payload.text).toBe('The board changed, try again.');
    expect(await pendingRenders(game.id)).toHaveLength(0);
  });

  it('takes turns with the bot starting each rematch (ADR 0005)', async () => {
    let version = 0;
    const created0 = await createGame<State>(db, {
      statePublic: false,
      botId: 'games',
      gameType: ticTacToe.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'vs_bot',
      botLevel: 'easy',
      state: initialState(startingSeat(0)),
      players: [
        { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
        { seat: 1, kind: 'bot', displayName: 'Bot' },
      ],
    });
    if (!created0) throw new Error('no game');
    created.push(created0.id);
    const messageId = nextMessageId++;
    await db.rpc('attach_message', {
      p_game_id: created0.id,
      p_chat_id: CHAT.id,
      p_message_id: messageId,
    });
    const load = async () => {
      const game = await findGame<State>(db, ticTacToe.type, created0.id);
      if (!game) throw new Error('no game');
      return game;
    };
    /** Ends the round in play, whatever its board. */
    const finish = async () => {
      const game = await load();
      const saved = await saveGame<State>(db, game, {
        state: { cells: [0, 0, 0, 1, 1, null, null, null, null], turn: 1 },
        statePublic: false,
        status: 'finished',
        round: game.round,
        moves: [],
        result: 'win',
        winnerSeat: 0,
      });
      if (!saved) throw new Error('stale');
      version = saved.version;
      return `ttr:${gameIdToHex(game.id)}:${version}`;
    };
    const { bot, calls } = harness(db);

    // Two taps at once: one new round, with one first move by the bot.
    const second = await finish();
    await Promise.all([
      bot.handleUpdate(tap(ADA, second, messageId)),
      bot.handleUpdate(tap(ADA, second, messageId)),
    ]);
    const botStarted = await load();
    expect(botStarted).toMatchObject({
      status: 'playing',
      round: 1,
      version: version + 1,
      result: null,
      winnerSeat: null,
      state: { turn: 0 },
    });
    expect(botStarted.state.cells.filter((c) => c !== null)).toEqual([1]);
    const { data: moves } = await db
      .from('game_moves')
      .select('version, round, seat')
      .eq('game_id', created0.id);
    expect(moves).toEqual([{ version: version + 1, round: 1, seat: 1 }]);
    expect(calls('editMessageText').at(-1)?.payload.text).toMatch(
      /Bot \(Easy\) vs .*Ada · round 2/,
    );

    // The third round is the person's again.
    await bot.handleUpdate(tap(ADA, await finish(), messageId));
    expect(await load()).toMatchObject({
      round: 2,
      version: version + 1,
      state: initialState(0),
    });
  });

  it('attaches an invitation whose message id was not saved on the first tap', async () => {
    // A database whose attach_message fails, as after a blip right after posting.
    const flaky = new Proxy(db, {
      get(target, property, receiver) {
        if (property !== 'rpc') return Reflect.get(target, property, receiver);
        return (fn: string, args: object) =>
          fn === 'attach_message'
            ? Promise.resolve({ data: null, error: { message: 'connection reset' } })
            : target.rpc(fn as never, args as never);
      },
    });
    const posting = harness(flaky);
    await posting.bot.handleUpdate(command(ADA, '/play'));

    const [invitation] = posting.calls('sendMessage');
    const markup = invitation?.payload.reply_markup as {
      inline_keyboard: { callback_data: string }[][];
    };
    const joinData = markup.inline_keyboard[0]?.[0]?.callback_data ?? '';
    const gameId = gameIdFromHex(joinData.split(':')[1] ?? '');
    created.push(gameId);
    expect((await findGame<State>(db, ticTacToe.type, gameId))?.message).toBeNull();

    // The invitation's message id, as the stub answered sendMessage.
    const posted = nextMessageId - 1;
    const { bot, calls } = harness(db);
    await bot.handleUpdate(tap(BEN, joinData, posted));

    expect(calls('editMessageText')[0]?.payload).toMatchObject({
      chat_id: CHAT.id,
      message_id: posted,
    });
    const joined = await findGame<State>(db, ticTacToe.type, gameId);
    expect(joined?.status).toBe('playing');
    expect(joined?.message).toEqual({ chatId: CHAT.id, messageId: posted, threadId: null });
  });
});
