import { defineBot } from '@xesmona/contracts';
import { InlineKeyboard } from 'grammy';
import { gamesApi } from './api';
import { CHAT_GAMES, gameViews } from './catalog';
import { startClockTicker } from './games/clock';
import { chatView, inlineResults, registerInvitations } from './games/invitations';
import { startWorker } from './games/render';
import { processNotices } from './notices/worker';
import { displayName } from './games/model';
import { clockTick, upsertUser } from './games/store';
import { REMINDERS_LINE, startLine } from './games/texts';

export const gamesBot = defineBot({
  id: 'games',
  description: 'Xesmona multiplayer games',
  setup(bot, config, { db }) {
    // Games that can be played here (a Mini App game needs MINIAPP_URL).
    const available = CHAT_GAMES.filter((game) => chatView(game, config.MINIAPP_URL));

    bot.command('start', async (ctx) => {
      const text =
        "Hi! I'm the Xesmona games bot.\n\n" +
        available.map((game) => `${startLine(game)}\n`).join('') +
        'Or type @' +
        ctx.me.username +
        ' in any chat to send a game there.' +
        (available.some((game) => game.play.miniApp) ? `\n\n${REMINDERS_LINE}` : '');
      // `web_app` buttons are not allowed in groups: we use a `url` button
      // with the Mini App direct link (https://t.me/<bot>/<app>?startapp=...).
      if (!config.MINIAPP_URL) return void (await ctx.reply(text));
      await ctx.reply(text, {
        reply_markup: new InlineKeyboard().url('🎮 Open games', config.MINIAPP_URL),
      });
    });

    bot.command('ping', (ctx) => ctx.reply('pong 🏓'));

    // One inline answer for every game: Telegram uses the first answer only.
    bot.on('inline_query', async (ctx) => {
      await upsertUser(db, ctx.from);
      const name = displayName(ctx.from);
      await ctx.answerInlineQuery(
        CHAT_GAMES.flatMap((game) =>
          inlineResults(game, config.MINIAPP_URL, name, ctx.from.id, ctx.inlineQuery.chat_type),
        ),
        // Buttons carry the sender's id, so results can't be shared between users.
        { cache_time: 0, is_personal: true },
      );
    });

    for (const game of CHAT_GAMES) {
      registerInvitations(bot, db, 'games', game, config.MINIAPP_URL);
    }
  },
  api: gamesApi,
  start: (bot, config, { db }) => {
    const miniAppUrl = config.MINIAPP_URL;
    // Turn notices in groups (ADR 0018) for the Mini App games; they need its link.
    const games = new Map(
      CHAT_GAMES.filter((game) => game.play.miniApp).map((game) => [game.engine.type, game]),
    );
    const jobs = miniAppUrl ? [() => processNotices(bot.api, db, { games, miniAppUrl })] : [];
    const stops = [
      startWorker(bot.api, db, gameViews(config), { jobs }),
      // Competitive clocks (ADR 0019), on a timer of their own: a slow render can't delay a flag.
      startClockTicker(() => clockTick(db)),
    ];
    return async () => {
      await Promise.all(stops.map((stop) => stop()));
    };
  },
});
