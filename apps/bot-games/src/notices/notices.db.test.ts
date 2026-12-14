// Runs against the local Supabase (`pnpm db:start`); skipped when it isn't configured.
// Turn notices (ADR 0018): scheduling by the trigger on `games`, the SQL functions, and the job
// that sends and deletes notices with a fake Telegram API. One file, so the claims of one part
// don't lease the other's rows while both run.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xesmona/contracts';
import type { TurnState } from '@xesmona/games';
import { timeControlFor } from '@xesmona/games/clock';
import { caps } from '@xesmona/games/caps';
import { fleet } from '@xesmona/games/fleet';
import { fourInARow, type State } from '@xesmona/games/four-in-a-row';
import { GrammyError, type Api } from 'grammy';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_GAMES } from '../catalog';
import type { Game } from '../games/model';
import { clearCooldowns, cooldownLeft } from '../games/render';
import {
  attachMessage,
  createGame,
  findGame,
  joinGame,
  readyGame,
  saveGame,
  setTimeControl,
  upsertUser,
} from '../games/store';
import {
  claimNotices,
  clearPresence,
  dropNotice,
  loadPresence,
  noticeDeleted,
  noticeSent,
  rescheduleNotice,
  touchPresence,
} from './store';
import { processNotices, type NoticeOptions } from './worker';

const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const {
  SUPABASE_URL: url,
  SUPABASE_SECRET_KEY: key,
  SUPABASE_PUBLISHABLE_KEY: publishableKey,
} = process.env;

// Ids far from real Telegram ids, removed after the run.
const ADA = { id: 9_000_000_051, first_name: 'Ada' };
const BRUNO = { id: 9_000_000_052, first_name: 'Bruno', username: 'bruno_test' };
const GROUP_ID = -9_000_000_051;
const PRIVATE_ID = 9_000_000_051;

describe.skipIf(!url || !key)('turn notices (local database)', () => {
  // Created in a hook: `skipIf` still runs this callback, and createClient throws without a URL.
  let db: SupabaseClient<Database>;
  beforeAll(async () => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
    await upsertUser(db, ADA);
    await upsertUser(db, BRUNO);
  });
  const created: string[] = [];
  let messageId = 1;

  afterAll(async () => {
    await db.from('games').delete().in('id', created);
    await db.from('telegram_users').delete().in('id', [ADA.id, BRUNO.id]);
  });

  /** An invitation posted with `/four` in `chatId`, joined by Bruno when `join` is set. */
  async function invitation(chatId = GROUP_ID): Promise<Game<State>> {
    const game = await createGame<State>(db, {
      statePublic: false,
      botId: 'games',
      gameType: fourInARow.type,
      createdBy: ADA.id,
      status: 'waiting',
      state: fourInARow.initialState(0),
      players: [{ seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' }],
    });
    if (!game) throw new Error('no game');
    created.push(game.id);
    await attachMessage(db, game.id, chatId, messageId++);
    const attached = await findGame<State>(db, fourInARow.type, game.id);
    if (!attached) throw new Error('no game');
    return attached;
  }

  async function started(chatId = GROUP_ID): Promise<Game<State>> {
    const waiting = await invitation(chatId);
    const joined = await joinGame(db, waiting, BRUNO, fourInARow.initialState(0), false);
    if (!joined) throw new Error('stale');
    return joined;
  }

  /** Drops a disc in `column` for the seat to move. */
  async function move(
    game: Game<State>,
    column: number,
    status: 'playing' | 'finished' = 'playing',
  ) {
    const result = fourInARow.applyMove(game.state, game.state.turn, column);
    if (!result.ok) throw new Error(result.reason);
    const saved = await saveGame(db, game, {
      statePublic: false,
      state: result.state,
      status,
      round: 0,
      moves: [{ seat: game.state.turn, move: fourInARow.encodeMove(column) }],
      ...(status === 'finished' && { result: 'win' as const, winnerSeat: game.state.turn }),
    });
    if (!saved) throw new Error('stale');
    return saved;
  }

  async function row(gameId: string) {
    const { data } = await db.from('game_notices').select('*').eq('game_id', gameId).maybeSingle();
    return data;
  }

  const secondsUntil = (time: string | null | undefined) =>
    time ? (new Date(time).getTime() - Date.now()) / 1000 : Number.NaN;

  it('schedules the start of a game in a group 60 s ahead', async () => {
    const waiting = await invitation();
    expect(await row(waiting.id)).toBeNull();
    const game = await started();
    const notice = await row(game.id);
    expect(notice).toMatchObject({ version: game.version, is_start: true, attempts: 0 });
    expect(secondsUntil(notice?.not_before)).toBeGreaterThan(50);
    expect(secondsUntil(notice?.not_before)).toBeLessThanOrEqual(61);
  });

  it('moves the version and the time on every move', async () => {
    const game = await move(await started(), 3);
    const notice = await row(game.id);
    expect(notice).toMatchObject({ version: game.version, is_start: false });
    expect(secondsUntil(notice?.not_before)).toBeGreaterThan(50);
  });

  it('makes a live notice due right away when the game changes', async () => {
    const game = await started();
    await noticeSent(db, game.id, game.version, [0], 777);
    const moved = await move(game, 3);
    const notice = await row(game.id);
    expect(notice).toMatchObject({ version: moved.version, live_message_id: 777 });
    expect(secondsUntil(notice?.not_before)).toBeLessThan(2);
  });

  it('makes the row due when the game ends', async () => {
    const game = await started();
    const finished = await move(game, 3, 'finished');
    const notice = await row(game.id);
    expect(notice).toMatchObject({ version: finished.version });
    expect(secondsUntil(notice?.not_before)).toBeLessThan(2);
  });

  it('schedules nothing vs bot, inline or in a private chat', async () => {
    const vsBot = await createGame<State>(db, {
      statePublic: false,
      botId: 'games',
      gameType: fourInARow.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'vs_bot',
      botLevel: 'easy',
      state: fourInARow.initialState(0),
      players: [
        { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
        { seat: 1, kind: 'bot', displayName: 'Bot' },
      ],
    });
    if (!vsBot) throw new Error('no game');
    created.push(vsBot.id);
    await attachMessage(db, vsBot.id, GROUP_ID, messageId++);
    const vsBotAttached = await findGame<State>(db, fourInARow.type, vsBot.id);
    if (!vsBotAttached) throw new Error('no game');
    await move(vsBotAttached, 3);

    const inline = await createGame<State>(db, {
      statePublic: false,
      botId: 'games',
      gameType: fourInARow.type,
      createdBy: ADA.id,
      status: 'playing',
      mode: 'pvp',
      state: fourInARow.initialState(0),
      inlineMessageId: `notices-test-${Date.now()}`,
      players: [
        { seat: 0, kind: 'human', telegramUserId: ADA.id, displayName: 'Ada' },
        { seat: 1, kind: 'human', telegramUserId: BRUNO.id, displayName: '@bruno_test' },
      ],
    });
    if (!inline) throw new Error('no game');
    created.push(inline.id);
    await move(inline, 3);

    const privateChat = await move(await started(PRIVATE_ID), 3);

    for (const id of [vsBot.id, inline.id, privateChat.id]) expect(await row(id)).toBeNull();
  });

  it('claims only due rows and leases them', async () => {
    const due = await started();
    const later = await started();
    await rescheduleNotice(db, due.id, due.version, 0);
    const claimed = (await claimNotices(db, 100)).map((notice) => notice.gameId);
    expect(claimed).toContain(due.id);
    expect(claimed).not.toContain(later.id);
    // Leased: a second claimer doesn't get it.
    expect((await claimNotices(db, 100)).map((notice) => notice.gameId)).not.toContain(due.id);
  });

  it('records sent notices without clearing a newer change', async () => {
    const game = await started();
    await noticeSent(db, game.id, game.version, [0], 41);
    const sent = await row(game.id);
    expect(sent).toMatchObject({ live_message_id: 41, live_seats: [0], not_before: null });
    expect(sent?.notified_at_0).not.toBeNull();
    expect(sent?.notified_at_1).toBeNull();

    // Sent about an old version: the message is kept, the newer change stays pending.
    const moved = await move(game, 3);
    await noticeSent(db, game.id, game.version, [1], 42);
    const newer = await row(game.id);
    expect(newer).toMatchObject({ version: moved.version, live_message_id: 42 });
    expect(newer?.not_before).not.toBeNull();

    await noticeDeleted(db, game.id, 41);
    expect(await row(game.id)).toMatchObject({ live_message_id: 42 });
    await noticeDeleted(db, game.id, 42);
    expect(await row(game.id)).toMatchObject({ live_message_id: null, live_seats: null });
  });

  it('reschedules and drops only the change it was given', async () => {
    const game = await started();
    await rescheduleNotice(db, game.id, game.version - 1, 0);
    expect(secondsUntil((await row(game.id))?.not_before)).toBeGreaterThan(50);
    await rescheduleNotice(db, game.id, game.version, 120, true);
    const later = await row(game.id);
    expect(secondsUntil(later?.not_before)).toBeGreaterThan(110);
    expect(later?.attempts).toBe(1);
    await rescheduleNotice(db, game.id, game.version, null);
    expect((await row(game.id))?.not_before).toBeNull();

    await dropNotice(db, game.id, game.version - 1);
    expect(await row(game.id)).not.toBeNull();
    await dropNotice(db, game.id, game.version);
    expect(await row(game.id)).toBeNull();
  });

  it('keeps when each player was last seen', async () => {
    const game = await started();
    await touchPresence(db, game.id, ADA.id);
    const seen = await loadPresence(db, game.id);
    expect(seen.get(ADA.id)?.getTime()).toBeGreaterThan(Date.now() - 5_000);
    expect(seen.has(BRUNO.id)).toBe(false);
    await clearPresence(db, game.id, ADA.id);
    expect((await loadPresence(db, game.id)).size).toBe(0);
  });

  it.skipIf(!publishableKey)('refuses the functions to clients', async () => {
    const anon = createClient<Database>(url ?? '', publishableKey ?? '', {
      auth: { persistSession: false },
    });
    const game = await started();
    const { error } = await anon.rpc('touch_presence', {
      p_game_id: game.id,
      p_telegram_user_id: ADA.id,
    });
    expect(error).not.toBeNull();
    const claim = await anon.rpc('claim_notices', {});
    expect(claim.error).not.toBeNull();
  });
});

// The job's own players and group, apart from the scheduling tests above.
const JOB_ADA = { id: 9_000_000_061, first_name: 'Ada' };
const JOB_BRUNO = { id: 9_000_000_062, first_name: 'Bruno', username: 'bruno_notice_test' };
const JOB_GROUP_ID = -9_000_000_061;
const MINIAPP_URL = 'https://t.me/test_bot/games';

const OPTIONS: NoticeOptions = {
  games: new Map(
    CHAT_GAMES.filter((game) => game.play.miniApp).map((game) => [game.engine.type, game]),
  ),
  miniAppUrl: MINIAPP_URL,
};

function apiError(error_code: number, description: string, retry_after?: number) {
  return new GrammyError(
    description,
    {
      ok: false,
      error_code,
      description,
      ...(retry_after !== undefined && { parameters: { retry_after } }),
    },
    'sendMessage',
    {},
  );
}

let nextMessageId = 5_000;

/** A Telegram API where everyone is a member and every message is sent, unless told otherwise. */
function fakeApi({
  send = () => Promise.resolve({ message_id: nextMessageId++ }),
  memberStatus = () => 'member',
}: {
  send?: () => Promise<{ message_id: number }>;
  memberStatus?: (userId: number) => string;
} = {}) {
  const sendMessage = vi.fn((_chatId: number, _text: string, _options?: object) => send());
  const deleteMessage = vi.fn((_chatId: number, _messageId: number) => Promise.resolve(true));
  const getChatMember = vi.fn((_chatId: number, userId: number) =>
    Promise.resolve({ status: memberStatus(userId) }),
  );
  return {
    api: { sendMessage, deleteMessage, getChatMember } as unknown as Api,
    sendMessage,
    deleteMessage,
  };
}

describe.skipIf(!url || !key)('turn notice job (local database)', () => {
  // Created in a hook: `skipIf` still runs this callback, and createClient throws without a URL.
  let db: SupabaseClient<Database>;
  beforeAll(async () => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
    await upsertUser(db, JOB_ADA);
    await upsertUser(db, JOB_BRUNO);
  });
  beforeEach(() => clearCooldowns());
  const created: string[] = [];
  let messageId = 1;

  afterAll(async () => {
    await db.from('games').delete().in('id', created);
    await db.from('telegram_users').delete().in('id', [JOB_ADA.id, JOB_BRUNO.id]);
  });

  /**
   * A game posted with its command in the group and joined by Bruno (seat 1); Ada starts. A
   * `competitive` one is switched to its preset first and joined into its `lobby` (ADR 0019).
   */
  async function started<S extends TurnState = State>(
    engine: { type: string; initialState(seat: 0): S } = fourInARow as unknown as {
      type: string;
      initialState(seat: 0): S;
    },
    competitive?: { lobby: 'lobby' | 'playing' },
  ): Promise<Game<S>> {
    const game = await createGame<S>(db, {
      statePublic: false,
      botId: 'games',
      gameType: engine.type,
      createdBy: JOB_ADA.id,
      status: 'waiting',
      state: engine.initialState(0),
      players: [{ seat: 0, kind: 'human', telegramUserId: JOB_ADA.id, displayName: 'Ada' }],
    });
    if (!game) throw new Error('no game');
    created.push(game.id);
    await attachMessage(db, game.id, JOB_GROUP_ID, messageId++, 77);
    let waiting = await findGame<S>(db, engine.type, game.id);
    if (!waiting) throw new Error('no game');
    if (competitive) {
      waiting = await setTimeControl(db, waiting, JOB_ADA.id, timeControlFor(engine.type) ?? null);
      if (!waiting) throw new Error('stale');
    }
    const joined = await joinGame(
      db,
      waiting,
      JOB_BRUNO,
      engine.initialState(0),
      false,
      competitive?.lobby,
    );
    if (!joined) throw new Error('stale');
    return joined;
  }

  async function move(
    game: Game<State>,
    column: number,
    status: 'playing' | 'finished' = 'playing',
  ) {
    const result = fourInARow.applyMove(game.state, game.state.turn, column);
    if (!result.ok) throw new Error(result.reason);
    const saved = await saveGame(db, game, {
      statePublic: false,
      state: result.state,
      status,
      round: 0,
      moves: [{ seat: game.state.turn, move: fourInARow.encodeMove(column) }],
      ...(status === 'finished' && { result: 'win' as const, winnerSeat: game.state.turn }),
    });
    if (!saved) throw new Error('stale');
    return saved;
  }

  /** As if the change happened `seconds` ago and the row is due. */
  const age = (gameId: string, seconds = 61) =>
    db
      .from('game_notices')
      .update({
        changed_at: new Date(Date.now() - seconds * 1000).toISOString(),
        not_before: new Date(Date.now() - 1000).toISOString(),
      })
      .eq('game_id', gameId);

  async function row(gameId: string) {
    const { data } = await db.from('game_notices').select('*').eq('game_id', gameId).maybeSingle();
    return data;
  }

  /** Runs the job until this game's row has been handled (other tests' rows may be due too). */
  const run = (api: Api) => processNotices(api, db, OPTIONS);

  it('tells the creator, with a mention and a button, when someone joins', async () => {
    const game = await started();
    await age(game.id);
    const { api, sendMessage } = fakeApi();
    await run(api);

    const call = sendMessage.mock.calls.find(([chatId]) => chatId === JOB_GROUP_ID);
    expect(call).toBeDefined();
    const [, text, options] = call as unknown as [number, string, Record<string, unknown>];
    expect(text).toBe(
      `<a href="tg://user?id=${JOB_ADA.id}">Ada</a>, @${JOB_BRUNO.username} joined: ` +
        "it's your turn in Four in a row.",
    );
    expect(options).toMatchObject({
      parse_mode: 'HTML',
      message_thread_id: 77,
      reply_parameters: {
        message_id: game.message && 'messageId' in game.message ? game.message.messageId : -1,
        allow_sending_without_reply: true,
      },
    });
    expect(JSON.stringify(options.reply_markup)).toContain(MINIAPP_URL);
    expect(await row(game.id)).toMatchObject({ live_seats: [0], not_before: null });
  });

  it('sends nothing to a player who is watching, or before the delay', async () => {
    const watched = await started();
    await touchPresence(db, watched.id, JOB_ADA.id);
    await age(watched.id);
    const early = await started();
    await age(early.id, 10);
    const { api, sendMessage } = fakeApi();
    await run(api);
    expect(sendMessage.mock.calls.filter(([chatId]) => chatId === JOB_GROUP_ID)).toEqual([]);
    expect(await row(watched.id)).toMatchObject({ not_before: null, live_message_id: null });
    expect(new Date((await row(early.id))?.not_before ?? 0).getTime()).toBeGreaterThan(
      Date.now() + 40_000,
    );
  });

  it('deletes the notice when the player moves, and when the game ends', async () => {
    const game = await started();
    await age(game.id);
    const { api, deleteMessage } = fakeApi();
    await run(api);
    const live = (await row(game.id))?.live_message_id;
    expect(live).not.toBeNull();

    // Ada moves: the notice that mentions her goes at once, Bruno's waits for the delay.
    const moved = await move(game, 3);
    await run(api);
    expect(deleteMessage).toHaveBeenCalledWith(JOB_GROUP_ID, live);
    expect(await row(game.id)).toMatchObject({ live_message_id: null });

    // Bruno is notified, then the game ends: the notice goes and the row with it.
    await age(game.id);
    await run(api);
    const second = (await row(game.id))?.live_message_id;
    expect(second).not.toBeNull();
    await move(moved, 4, 'finished');
    await run(api);
    expect(deleteMessage).toHaveBeenCalledWith(JOB_GROUP_ID, second);
    expect(await row(game.id)).toBeNull();
  });

  it('keeps one live notice per game and waits out the cooldown', async () => {
    const game = await started();
    await age(game.id);
    const { api, sendMessage, deleteMessage } = fakeApi();
    await run(api);
    const first = (await row(game.id))?.live_message_id;

    // Ada and Bruno move before the job runs: it's Ada's turn again, so the notice that
    // mentions her still holds and stays; a new one would wait for her cooldown.
    const twice = await move(await move(game, 3), 3);
    await age(twice.id);
    await run(api);
    expect(deleteMessage.mock.calls.filter(([chatId]) => chatId === JOB_GROUP_ID)).toEqual([]);
    const waiting = await row(game.id);
    expect(waiting?.live_message_id).toBe(first);
    expect(new Date(waiting?.not_before ?? 0).getTime()).toBeGreaterThan(Date.now() + 200_000);
    expect(sendMessage.mock.calls.filter(([chatId]) => chatId === JOB_GROUP_ID)).toHaveLength(1);

    // Ada moves and the notice goes; Bruno, never notified, gets his own after the delay, and
    // the previous one is not sent twice.
    await move(twice, 4);
    await run(api);
    expect(deleteMessage).toHaveBeenCalledWith(JOB_GROUP_ID, first);
    await age(game.id);
    await run(api);
    expect(sendMessage.mock.calls.filter(([chatId]) => chatId === JOB_GROUP_ID)).toHaveLength(2);
    expect(await row(game.id)).toMatchObject({ live_seats: [1] });
  });

  it('mentions nobody who left the group', async () => {
    const game = await started();
    await age(game.id);
    const { api, sendMessage } = fakeApi({ memberStatus: () => 'left' });
    await run(api);
    expect(sendMessage.mock.calls.filter(([chatId]) => chatId === JOB_GROUP_ID)).toEqual([]);
    expect(await row(game.id)).toMatchObject({ not_before: null, live_message_id: null });
  });

  it('asks both players to place their fleets in Sink the Fleet', async () => {
    const game = await started(fleet);
    await age(game.id);
    const { api, sendMessage } = fakeApi();
    await run(api);
    const text = sendMessage.mock.calls.find(([chatId]) => chatId === JOB_GROUP_ID)?.[1];
    expect(text).toBe(
      `<a href="tg://user?id=${JOB_ADA.id}">Ada</a>, @${JOB_BRUNO.username}, ` +
        'place your fleets in Sink the Fleet.',
    );
    expect(await row(game.id)).toMatchObject({ live_seats: [0, 1] });
  });

  it('asks both players to choose their formations in Cap Football', async () => {
    const game = await started(caps);
    await age(game.id);
    const { api, sendMessage } = fakeApi();
    await run(api);
    const text = sendMessage.mock.calls.find(([chatId]) => chatId === JOB_GROUP_ID)?.[1];
    expect(text).toBe(
      `<a href="tg://user?id=${JOB_ADA.id}">Ada</a>, @${JOB_BRUNO.username}, ` +
        'choose your formations in Cap Football.',
    );
    expect(await row(game.id)).toMatchObject({ live_seats: [0, 1] });
  });

  it('mentions only the creator of a competitive lobby, at once, until they are ready', async () => {
    const game = await started(undefined, { lobby: 'lobby' });
    // Due at once: no 60 s delay in a lobby (ADR 0019).
    const { api, sendMessage, deleteMessage } = fakeApi();
    await run(api);
    const calls = sendMessage.mock.calls.filter(([chatId]) => chatId === JOB_GROUP_ID);
    expect(calls.map(([, text]) => text)).toEqual([
      `<a href="tg://user?id=${JOB_ADA.id}">Ada</a>, @${JOB_BRUNO.username} joined your ` +
        'competitive game of Four in a row: open it and tap Ready within 2 min.',
    ]);
    const live = (await row(game.id))?.live_message_id;
    expect(await row(game.id)).toMatchObject({ live_seats: [0] });

    // Bruno is ready first: the notice stays. Then Ada: it goes, and once the clock runs the row
    // goes too (no turn notices in a competitive game).
    const bruno = await readyGame(db, game, 1, 0);
    await run(api);
    expect(deleteMessage).not.toHaveBeenCalled();
    await readyGame(db, bruno, 0, 0);
    await run(api);
    expect(deleteMessage).toHaveBeenCalledWith(JOB_GROUP_ID, live);
    expect(sendMessage.mock.calls.filter(([chatId]) => chatId === JOB_GROUP_ID)).toHaveLength(1);
    expect(await row(game.id)).toBeNull();
  });

  it("asks a setup lobby's creator to place their fleet", async () => {
    const game = await started(fleet, { lobby: 'playing' });
    const { api, sendMessage } = fakeApi();
    await run(api);
    const text = sendMessage.mock.calls.find(([chatId]) => chatId === JOB_GROUP_ID)?.[1];
    expect(text).toBe(
      `<a href="tg://user?id=${JOB_ADA.id}">Ada</a>, @${JOB_BRUNO.username} joined your ` +
        'competitive game of Sink the Fleet: open it and place your fleet within 2 min.',
    );
    expect(await row(game.id)).toMatchObject({ live_seats: [0] });
  });

  it('waits out a 429 and gives up on a 403', async () => {
    const limited = await started();
    await age(limited.id);
    await run(fakeApi({ send: () => Promise.reject(apiError(429, 'Too Many Requests', 30)) }).api);
    expect(cooldownLeft(`chat:${JOB_GROUP_ID}`)).toBeGreaterThan(20);
    const retry = await row(limited.id);
    expect(retry?.attempts).toBe(1);
    expect(new Date(retry?.not_before ?? 0).getTime()).toBeGreaterThan(Date.now() + 20_000);

    clearCooldowns();
    const forbidden = await started();
    await age(forbidden.id);
    await run(fakeApi({ send: () => Promise.reject(apiError(403, 'Forbidden')) }).api);
    expect(await row(forbidden.id)).toMatchObject({ not_before: null, live_message_id: null });
  });
});
