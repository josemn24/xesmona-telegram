// Use the actual command, callback, signed API and database. Only Telegram's transport is stubbed.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import type { Database, Db, Json } from '@xesmona/contracts';
import { BOT_LEVELS, BOT_LEVEL_NAMES, type BotLevel } from '@xesmona/games';
import { gameIdFromHex, type GameSnapshot } from '@xesmona/games/api';
import { applyMove, type LastShot, type State } from '@xesmona/games/caps';
import { signInitData } from '@xesmona/telegram-auth/testing';
import { Bot } from 'grammy';
import type { Update, UserFromGetMe } from 'grammy/types';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { gamesApi } from '../api';
import { gamesBot } from '../index';
import { chatView } from '../games/invitations';
import { renderGame } from '../games/render';
import { findGame } from '../games/store';
import { MESSAGES, ownGameText } from '../games/texts';
import { capsGame } from './game';

const env = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
const local = !!url && /^http:\/\/(127\.0\.0\.1|localhost):/.test(url);
const config = { TOKEN: '123:test', MINIAPP_URL: 'https://t.me/test_bot/games' };
const ada = { id: 9_000_000_131, first_name: 'Ada', is_bot: false };
const ben = { id: 9_000_000_132, first_name: 'Ben', is_bot: false };
const chat = { id: -9_000_000_131, type: 'group', title: 'Test' };
type Reply = {
  text: string;
  reply_markup: { inline_keyboard: { text: string; callback_data: string; url: string }[][] };
};

describe.skipIf(!key || !local)('Cap Football invitations (local database)', () => {
  let db: Db;
  beforeAll(() => {
    db = createClient<Database>(url ?? '', key ?? '', { auth: { persistSession: false } });
  });
  afterEach(async () => {
    await db.from('games').delete().eq('created_by', ada.id).eq('game_type', 'caps');
    await db.from('telegram_users').delete().in('id', [ada.id, ben.id]);
  });

  /** `games.state_public`: Cap Football's states are public outside the setup (ADR 0023). */
  async function statePublic(id: string) {
    const { data } = await db.from('games').select('state_public').eq('id', id).single();
    return data?.state_public;
  }

  // Arrange an open lane in regular play, independent of the random start.
  async function winningChance(id: string, state: State) {
    const board = structuredClone(state);
    board.score = [1, 1];
    board.isKickoff = false;
    board.ball = { x: 300, y: 120 };
    board.caps[0] = { x: 300, y: 250 };
    board.caps[5] = { x: 60, y: 72 };
    // Keep every other piece out of the shooting lane.
    for (const i of [1, 2, 3, 4, 6, 7, 8, 9]) {
      const side = i % 5;
      board.caps[i] = { x: side % 2 ? 100 : 500, y: (i < 5 ? 650 : 150) + (side > 2 ? 150 : 0) };
    }
    const { error } = await db
      .from('games')
      .update({ state: board as unknown as Json })
      .eq('id', id);
    expect(error).toBeNull();
    return { cap: 0, dx: 0, dy: -720 };
  }

  async function invitation(source: string) {
    const botInfo = {
      id: 1,
      is_bot: true,
      first_name: 'Bot',
      username: 'test_bot',
    } as UserFromGetMe;
    const bot = new Bot(config.TOKEN, { botInfo });
    const calls = new Map<string, Reply>();
    const message = {
      message_id: 42,
      chat:
        source === 'private' ? { type: 'private', id: ada.id, first_name: ada.first_name } : chat,
      date: 0,
      text: 'game',
    };
    bot.api.config.use(async (prev, method, payload) => {
      calls.set(method, payload as unknown as Reply);
      return { ok: true, result: method === 'sendMessage' ? message : true } as unknown as Awaited<
        ReturnType<typeof prev>
      >;
    });
    gamesBot.setup(bot, config, { db });
    const app = gamesApi(bot, config, { db });
    let update = 0;
    const send = (payload: object) =>
      bot.handleUpdate({ update_id: ++update, ...payload } as Update);
    const origin = source === 'inline' ? { inline_message_id: randomUUID() } : { message };
    const tap = (data: string, from = ben) =>
      send({
        callback_query: { ...origin, data, from, id: String(update), chat_instance: '1' },
      });
    let invite: Reply;
    if (source !== 'inline') {
      await send({
        message: {
          ...message,
          message_id: 41,
          text: '/caps',
          from: ada,
          entities: [{ type: 'bot_command', offset: 0, length: 5 }],
        },
      });
      invite = calls.get('sendMessage')!;
    } else {
      await send({ inline_query: { id: '1', query: 'caps', offset: '', from: ada } });
      const { results } = calls.get('answerInlineQuery') as unknown as { results: Reply[] };
      expect(results).toHaveLength(1);
      invite = results[0]!;
    }
    const buttons = invite.reply_markup.inline_keyboard.flat();
    // Only a group invitation offers the competitive mode (ADR 0024).
    expect(buttons.map((b) => b.text)).toEqual(
      source === 'group'
        ? ['✋ Join', '🤖 Play vs bot', '⏱ Competitive']
        : ['✋ Join', '🤖 Play vs bot'],
    );
    const join = buttons[0]!.callback_data;
    const open = () => {
      const link = calls.get('editMessageText')!.reply_markup.inline_keyboard[0]![0]!.url;
      expect(link).toMatch(/^https:\/\/t\.me\/test_bot\/games\?startapp=[a-f0-9]{32}$/);
      return gameIdFromHex(link.split('=')[1]!);
    };
    async function choose(level: BotLevel) {
      await tap(join, ada);
      expect(calls.get('answerCallbackQuery')?.text).toBe(ownGameText(capsGame));
      await tap(buttons[1]!.callback_data, ada);
      const levels = calls.get('editMessageText')!.reply_markup.inline_keyboard.flat();
      expect(levels.map((b) => b.text)).toEqual(['🙂 Easy', '😐 Normal', '😈 Hard']);
      const data = levels[BOT_LEVELS.indexOf(level)]!.callback_data;
      await tap(data, ben);
      expect(calls.get('answerCallbackQuery')?.text).toBe(MESSAGES.onlyCreator);
      return data;
    }
    const post = (id: string, version: number, move: object, user = ada, token = config.TOKEN) =>
      app.request(`/caps/${id}/moves`, {
        method: 'POST',
        headers: {
          authorization: 'tma ' + signInitData({ user }, token),
          'content-type': 'application/json',
        },
        body: JSON.stringify({ version, move }),
      });
    return { app, bot, calls, tap, join, open, choose, post };
  }

  /** A round opens in the formation setup: private, nothing placed, both seats to choose. */
  const setupRound = (turn: 0 | 1) => ({
    status: 'playing',
    state: {
      turn,
      shots: 0,
      formations: [null, null],
      caps: [],
      formationSeed: expect.any(Number),
    },
  });

  it.each(['group', 'inline'])('plays from a %s invitation to a rematch', async (source) => {
    const { app, bot, calls, tap, join, open, post } = await invitation(source);
    await tap(join);
    const id = open();
    const start = await findGame<State>(db, 'caps', id);
    expect(start).toMatchObject({ ...setupRound(0), mode: 'pvp', clock: null });
    expect(await statePublic(id)).toBe(false);
    let version = start!.version;
    // No shot before both formations are in, and only the four offered formations.
    expect((await post(id, version, { cap: 3, dx: 300, dy: -340 })).status).toBe(422);
    expect((await post(id, version, { formation: 'f3' })).status).toBe(422);
    // Ben chooses first: the row stays private and Ada's view doesn't show his choice.
    expect((await post(id, version, { formation: 'diamond' }, ben)).status).toBe(200);
    version++;
    expect(await statePublic(id)).toBe(false);
    const adaView = await app.request(`/caps/${id}`, {
      headers: { authorization: 'tma ' + signInitData({ user: ada }, config.TOKEN) },
    });
    expect(((await adaView.json()) as GameSnapshot<State>).state.formations).toEqual([null, null]);
    const placed = await post(id, version, { formation: 'balanced' });
    expect(placed.status).toBe(200);
    version++;
    let state = ((await placed.json()) as GameSnapshot<State>).state;
    expect(state).toMatchObject({ formations: ['balanced', 'diamond'], turn: 0, isKickoff: true });
    expect(state.caps).toHaveLength(10);
    expect(await statePublic(id)).toBe(true);
    for (const [i, user] of [ada, ben, ada].entries()) {
      const move =
        i === 2 ? await winningChance(id, state) : { cap: 3, dx: i === 0 ? 460 : -800, dy: 0 };
      const response = await post(id, version, move, user);
      expect(response.status).toBe(200);
      const saved = (await response.json()) as GameSnapshot<State>;
      expect(saved.version).toBe(++version);
      state = saved.state;
      expect(state.isKickoff).toBe(i === 2);
    }
    // Public state: both players' snapshots are the stored state itself.
    const stored = await findGame<State>(db, 'caps', id);
    for (const user of [ada, ben]) {
      const response = await app.request(`/caps/${id}`, {
        headers: { authorization: 'tma ' + signInitData({ user }, config.TOKEN) },
      });
      expect(((await response.json()) as GameSnapshot<State>).state).toEqual(stored?.state);
    }
    expect(await statePublic(id)).toBe(true);
    const end = await findGame<State>(db, 'caps', id);
    const view = chatView(capsGame, config.MINIAPP_URL);
    if (!end || !view) throw Error('missing final game');
    await renderGame(bot.api, db, end, view(end));
    const final = calls.get('editMessageText')!;
    expect(final.text).toContain('🔵 2 – 1 🟠\nAda wins!');
    await tap(final.reply_markup.inline_keyboard[0]![0]!.callback_data);
    // The rematch opens a new setup, so either player can change formation.
    expect(await findGame<State>(db, 'caps', id)).toMatchObject({
      ...setupRound(1),
      round: 1,
      version: version + 1,
    });
    expect(await statePublic(id)).toBe(false);
  });

  it.each([
    ['private', 'hard'],
    ['group', 'easy'],
    ['inline', 'normal'],
  ] as const)('starts %s vs %s once and stores both moves together', async (source, level) => {
    const { bot, calls, tap, open, choose, post } = await invitation(source);
    const data = await choose(level);
    await Promise.all([tap(data, ada), tap(data, ada)]);
    const id = open();
    const start = await findGame<State>(db, 'caps', id);
    if (!start) throw Error('missing game');
    expect(start).toMatchObject({
      ...setupRound(0),
      mode: 'vs_bot',
      botLevel: level,
      clock: null,
      players: [
        { seat: 0, kind: 'human' },
        { seat: 1, kind: 'bot', telegramUserId: null },
      ],
    });
    expect(calls.get('editMessageText')?.text).toContain(`🤖 Bot (${BOT_LEVEL_NAMES[level]})`);
    expect(await statePublic(id)).toBe(false);
    // The human's formation and the bot's reply are one save; then the human kicks off.
    const formation = { formation: 'attacking' };
    expect((await post(id, start.version, formation, ada, '123:wrong')).status).toBe(401);
    expect((await post(id, start.version, formation, ben)).status).toBe(403);
    const chosen = await Promise.all([
      post(id, start.version, formation),
      post(id, start.version, formation),
    ]);
    // A formation is a simultaneous move (ADR 0014): the lost race is retried on the saved game,
    // where Ada has already chosen, so it is refused and nothing is saved twice.
    expect(chosen.map((r) => r.status).sort()).toEqual([200, 422]);
    const kickoff = (await chosen.find((r) => r.ok)!.json()) as GameSnapshot<State>;
    expect(kickoff).toMatchObject({
      version: start.version + 2,
      state: { turn: 0, shots: 0, isKickoff: true, formations: ['attacking', expect.any(String)] },
    });
    expect(kickoff.state.caps).toHaveLength(10);
    expect(await statePublic(id)).toBe(true);
    let move = { cap: 3, dx: 300, dy: -340 };
    const human = applyMove(kickoff.state, 0, move);
    if (!human.ok) throw Error(human.reason);
    const shoot = (version: number) => post(id, version, move);
    const saved = (await (await shoot(kickoff.version)).json()) as GameSnapshot<State>;
    expect(saved).toMatchObject({
      version: kickoff.version + 2,
      botLevel: level,
      state: {
        turn: 0,
        shots: 2,
        last: { seat: 1, before: { ball: human.state.ball, caps: human.state.caps } },
      },
    });
    const { data: history } = await db
      .from('game_moves')
      .select('version, seat, move')
      .eq('game_id', id)
      .order('version');
    const { cap, dx, dy } = saved.state.last as LastShot;
    expect(history).toEqual([
      { version: start.version + 1, seat: 0, move: formation },
      { version: start.version + 2, seat: 1, move: { formation: kickoff.state.formations[1] } },
      { version: kickoff.version + 1, seat: 0, move },
      { version: kickoff.version + 2, seat: 1, move: { cap, dx, dy } },
    ]);
    expect(await statePublic(id)).toBe(true);
    if (level !== 'hard') return;
    move = await winningChance(id, saved.state);
    const last = await shoot(saved.version);
    expect(await last.json()).toMatchObject({
      status: 'finished',
      version: saved.version + 1,
      state: { shots: 3, score: [2, 1] },
    });
    const end = await findGame<State>(db, 'caps', id);
    const view = chatView(capsGame, config.MINIAPP_URL);
    if (!end || !view) throw Error('missing final game');
    await renderGame(bot.api, db, end, view(end));
    await tap(
      calls.get('editMessageText')!.reply_markup.inline_keyboard[0]![0]!.callback_data,
      ada,
    );
    expect(await findGame<State>(db, 'caps', id)).toMatchObject({
      ...setupRound(1),
      round: 1,
      botLevel: level,
      mode: 'vs_bot',
      version: saved.version + 2,
    });
    // The bot starts this round: once Ada chooses, it chooses and shoots in the same save.
    const opened = await post(id, saved.version + 2, formation);
    expect(await opened.json()).toMatchObject({
      version: saved.version + 5,
      state: {
        turn: 0,
        shots: 1,
        last: { seat: 1 },
        formations: ['attacking', expect.any(String)],
      },
    });
    expect(await statePublic(id)).toBe(true);
  });

  it('accepts a join or the chosen level, never both', async () => {
    const { open, tap, join, choose } = await invitation('group');
    const data = await choose('normal');
    await Promise.all([tap(join, ben), tap(data, ada)]);
    const game = await findGame<State>(db, 'caps', open());
    expect(game?.players).toHaveLength(2);
    expect(game?.status).toBe('playing');
    expect(game?.players[1]?.kind).toBe(game?.mode === 'vs_bot' ? 'bot' : 'human');
    expect(game?.botLevel).toBe(game?.mode === 'vs_bot' ? 'normal' : null);
  });
});
