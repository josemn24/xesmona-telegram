import { defineBot } from '@xesmona/contracts';
import { InlineKeyboard } from 'grammy';
import { gamesApi } from './api';
import { CHAT_GAMES, announcedGames, gameViews } from './catalog';
import { syncCommands } from './commands';
import { startClockTicker, tickClocks } from './games/clock';
import { inlineResults, isCommandQuery, matchesInlineQuery } from './games/inline';
import { registerInvitations } from './games/invitations';
import { startWorker } from './games/render';
import { processNotices } from './notices/worker';
import { displayName } from './games/model';
import { upsertUser } from './games/store';
import {
  ADMIN_PANEL_TEXT,
  PRIVATE_FALLBACK_TEXT,
  groupWelcomeText,
  helpText,
  startText,
} from './games/texts';

export const gamesBot = defineBot({
  id: 'games',
  description: 'Xesmona multiplayer games',
  setup(bot, config, { db }) {
    // The games shown in public (ADR 0025). Every game in CHAT_GAMES keeps its command and
    // callbacks below: one that isn't announced is still played by whoever sends its command.
    const announced = announcedGames(config);

    bot.command('start', async (ctx) => {
      const keyboard = new InlineKeyboard();
      // `web_app` buttons are not allowed in groups: we use a `url` button
      // with the Mini App direct link (https://t.me/<bot>/<app>?startapp=...).
      if (config.MINIAPP_URL) keyboard.url('🎮 Open games', config.MINIAPP_URL);
      if (ctx.chat.type === 'private') {
        keyboard.url('➕ Add to group', `https://t.me/${ctx.me.username}?startgroup=true`);
      }
      await ctx.reply(startText(announced, ctx.me.username), {
        ...(keyboard.inline_keyboard.flat().length > 0 && { reply_markup: keyboard }),
      });
    });

    bot.command('help', (ctx) => ctx.reply(helpText(announced, ctx.me.username)));

    // Added to a group (not a change of rights once in it): say how to start a game.
    bot.chatType(['group', 'supergroup']).on('my_chat_member', async (ctx) => {
      const { old_chat_member: before, new_chat_member: after } = ctx.myChatMember;
      const wasOut = before.status === 'left' || before.status === 'kicked';
      const isIn = after.status === 'member' || after.status === 'administrator';
      if (wasOut && isIn) await ctx.reply(groupWelcomeText(announced));
    });

    bot.command('ping', (ctx) => ctx.reply('pong 🏓'));

    // The admins' metrics panel (ADR 0020), in private only, where `web_app` buttons are allowed:
    // the panel gets initData signed with this bot's token. For anyone else, or without the
    // panel's URL, it's an unknown command: the private fallback answers. Not in the menu.
    bot.chatType('private').command('admin', async (ctx, next) => {
      if (!config.ADMIN_URL || !config.ADMIN_IDS?.has(ctx.from.id)) return next();
      await ctx.reply(ADMIN_PANEL_TEXT, {
        reply_markup: new InlineKeyboard().webApp('📊 Open metrics', config.ADMIN_URL),
      });
    });

    // One inline answer for every game: Telegram uses the first answer only. The text typed
    // after @bot filters the announced games; when it matches none, every announced game is
    // offered rather than an empty list. A game that isn't announced shows up only when the text
    // is exactly its command, like sending the command (ADR 0025).
    bot.on('inline_query', async (ctx) => {
      await upsertUser(db, ctx.from);
      const name = displayName(ctx.from);
      const { query } = ctx.inlineQuery;
      const matching = CHAT_GAMES.filter(
        (game) =>
          (announced.includes(game) && matchesInlineQuery(game, query)) ||
          isCommandQuery(game, query),
      );
      await ctx.answerInlineQuery(
        (matching.length > 0 ? matching : announced).flatMap((game) =>
          inlineResults(game, config.MINIAPP_URL, name, ctx.from.id, ctx.inlineQuery.chat_type),
        ),
        // Buttons carry the sender's id, so results can't be shared between users.
        { cache_time: 0, is_personal: true },
      );
    });

    for (const game of CHAT_GAMES) {
      registerInvitations(bot, db, 'games', game, config.MINIAPP_URL);
    }

    // Last, so every command above answers first: anything else written in private (text, an
    // unknown command, a sticker or a file) gets a pointer to /help. Not invitations sent with
    // @bot in this chat (`via_bot`), and not service messages.
    bot.chatType('private').on(['message:text', 'message:file'], async (ctx) => {
      if (ctx.message.via_bot) return;
      await ctx.reply(PRIVATE_FALLBACK_TEXT);
    });
  },
  api: gamesApi,
  start: (bot, config, { db }) => {
    const miniAppUrl = config.MINIAPP_URL;
    // Turn notices in groups (ADR 0018) for the Mini App games; they need its link.
    const engines = new Map(CHAT_GAMES.map((game) => [game.engine.type, game.engine]));
    const games = new Map(
      CHAT_GAMES.filter((game) => game.play.miniApp).map((game) => [game.engine.type, game]),
    );
    const jobs = miniAppUrl ? [() => processNotices(bot.api, db, { games, miniAppUrl })] : [];
    // The commands menu, published on every start (it is cheap and idempotent). A failure only
    // leaves the previous menu: log it without the error object, which may hold the token.
    syncCommands(bot.api, announcedGames(config)).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`[bot:games] setMyCommands failed: ${reason}`);
    });
    const stops = [
      startWorker(bot.api, db, gameViews(config), { jobs }),
      // Competitive clocks (ADR 0019), on a timer of their own: a slow render can't delay a flag.
      // Timeouts that are a rule of the game (ADR 0024) need the engine of their type.
      startClockTicker(() => tickClocks(db, (type) => engines.get(type))),
    ];
    return async () => {
      await Promise.all(stops.map((stop) => stop()));
    };
  },
});
