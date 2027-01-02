// The invitation lifecycle of every game in the chat: the command, joining, "Play vs bot" and
// its levels, the first tap on an inline message and the rematch (ADR 0005, ADR 0006). Each
// game describes itself with a `ChatGame`; its buttons carry `<prefix><action>:…` (ADR 0006).
// Who may do what is in ./invitation-rules; here a refusal becomes a toast or an alert.
import type { Db } from '@xesmona/contracts';
import { startingSeat, statePublic, type BotLevel, type TurnState } from '@xesmona/games';
import { gameIdFromHex } from '@xesmona/games/api';
import { lobbyKind, timeControlFor } from '@xesmona/games/clock';
import { InlineKeyboard, type Bot } from 'grammy';
import { LEVEL_BY_CODE, alert, match, onCallback, toast, type CallbackCtx } from './callback';
import { botLevelsOf, hasBot, singleLevel, type ChatGame } from './chat-game';
import {
  checkCreatorAction,
  checkJoin,
  checkRematch,
  type InvitationRefusal,
} from './invitation-rules';
import { inlineLevelKeyboard, invitationKeyboard, levelKeyboard } from './keyboards';
import { answerAfterCommit, attachFromCallback, postInvitation, redrawIfBehind } from './messages';
import { renderCallbackMessage, renderGame, type GameView } from './render';
import { BOT_PLAYER_NAME, displayName, type Game } from './model';
import {
  createGame,
  findGame,
  findGameByInlineMessage,
  getUserName,
  joinGame,
  saveGame,
  setTimeControl,
  startVsBot,
  upsertUser,
} from './store';
import { nextRound } from './turns';
import { MESSAGES, invitationText, levelText, noMiniAppText, ownGameText } from './texts';
import { chatView } from './views';

const ID = '([0-9a-f]{32})';
const VERSION = '(\\d+)';

/** Registers the game's command and invitation callbacks, then its own (`register`). */
export function registerInvitations<State extends TurnState>(
  bot: Bot,
  db: Db,
  botId: string,
  game: ChatGame<State>,
  miniAppUrl: string | undefined,
): void {
  const { engine, prefix } = game;
  const view = chatView(game, miniAppUrl);
  /** The first round's state, and whether every seat may see it (ADR 0023). */
  const initial = () => {
    const state = engine.initialState(startingSeat(0));
    return { state, statePublic: statePublic(engine, state) };
  };
  const find = (id: string) => findGame<State>(db, engine.type, id);
  const pattern = (action: string, rest: string) => new RegExp(`^${prefix}${action}:${rest}$`);

  /** A callback of this game. When it can't be played here, every tap says why. */
  function on(
    regExp: RegExp,
    handler: (ctx: CallbackCtx, show: (current: Game<State>) => GameView) => Promise<unknown>,
  ) {
    onCallback(bot, engine.type, regExp, (ctx) =>
      view ? handler(ctx, view) : alert(ctx, noMiniAppText(game)),
    );
  }

  /** Shows a started game in the message the tap came from. */
  async function showGame(
    ctx: CallbackCtx,
    current: Game<State>,
    show: (current: Game<State>) => GameView,
  ) {
    await answerAfterCommit(ctx);
    await renderGame(ctx.api, db, current, show(current));
  }

  /** A tap on an old version; redraws the message if it fell behind the game. */
  async function stale(ctx: CallbackCtx, current: Game<State>) {
    await redrawIfBehind(db, current);
    return toast(ctx, MESSAGES.stale);
  }

  /** Tells the player why `current` refused the tap (./invitation-rules). */
  function refuse(ctx: CallbackCtx, current: Game<State>, reason: InvitationRefusal) {
    switch (reason) {
      case 'started':
        return toast(ctx, MESSAGES.started);
      case 'only_creator':
        return alert(ctx, MESSAGES.onlyCreator);
      case 'own_game':
        return alert(ctx, ownGameText(game));
      case 'stale':
        return stale(ctx, current);
      case 'not_player':
        return alert(ctx, MESSAGES.notPlayer);
      case 'not_over':
        return toast(ctx, MESSAGES.notOver);
      case 'no_rematch':
        return toast(ctx, MESSAGES.noRematch);
    }
  }

  /** The game of an invitation button, with its message attached if it never was. */
  async function findInvitation(ctx: CallbackCtx) {
    const invitation = await find(gameIdFromHex(match(ctx, 1)));
    return invitation && attachFromCallback(db, ctx, invitation);
  }

  // --- Invitations ---------------------------------------------------------------------

  bot.command([game.command, ...(game.aliases ?? [])], async (ctx) => {
    const from = ctx.from;
    if (!from) return;
    if (!view) return void (await ctx.reply(noMiniAppText(game)));
    if (ctx.chat.type === 'private' && !hasBot(game)) {
      await ctx.reply(
        `Invite a friend to play ${game.name} with @${ctx.me.username} in any chat, or send /${game.command} in a group.`,
        { reply_markup: new InlineKeyboard().switchInline('Invite a friend', game.command) },
      );
      return;
    }
    await postInvitation(
      ctx,
      db,
      MESSAGES.error,
      async () => {
        await upsertUser(db, from);
        return createGame<State>(db, {
          botId,
          gameType: engine.type,
          createdBy: from.id,
          status: 'waiting',
          ...initial(),
          players: [
            { seat: 0, kind: 'human', telegramUserId: from.id, displayName: displayName(from) },
          ],
        });
      },
      (invitation) => ({
        text: invitationText(game, displayName(from)),
        keyboard: invitationKeyboard(game, invitation, {
          competitive: ctx.chat.type === 'group' || ctx.chat.type === 'supergroup',
        }),
      }),
    );
  });

  // Join an invitation.
  on(pattern('j', `${ID}:${VERSION}`), async (ctx, show) => {
    const invitation = await findInvitation(ctx);
    if (!invitation) return toast(ctx, MESSAGES.gone);
    const check = checkJoin(invitation, ctx.from.id, Number(match(ctx, 2)));
    if (!check.ok) return refuse(ctx, invitation, check.reason);
    await upsertUser(db, ctx.from);
    // Where a competitive game waits for its players (ADR 0019); a casual one starts at once.
    const lobby = lobbyKind(engine) === 'ready' ? 'lobby' : 'playing';
    const first = initial();
    const joined = await joinGame(db, invitation, ctx.from, first.state, first.statePublic, lobby);
    if (!joined) return toast(ctx, MESSAGES.started);
    await showGame(ctx, joined, show);
  });

  // Switch an invitation between casual and competitive (ADR 0019). Only its creator, only while
  // nobody has joined; the database also checks that it was posted in a group.
  if (timeControlFor(engine.type)) {
    on(pattern('c', `${ID}:${VERSION}`), async (ctx, show) => {
      const invitation = await findInvitation(ctx);
      if (!invitation) return toast(ctx, MESSAGES.gone);
      const check = checkCreatorAction(invitation, ctx.from.id, Number(match(ctx, 2)));
      if (!check.ok) return refuse(ctx, invitation, check.reason);
      const next = invitation.clock ? null : (timeControlFor(engine.type) ?? null);
      const switched = await setTimeControl(db, invitation, ctx.from.id, next);
      if (!switched) return toast(ctx, MESSAGES.stale);
      await showGame(ctx, switched, show);
    });
  }

  /** Starts an invitation vs bot at `level`. */
  async function startBot(
    ctx: CallbackCtx,
    invitation: Game<State>,
    level: BotLevel,
    show: (current: Game<State>) => GameView,
  ) {
    const first = initial();
    const started = await startVsBot(db, invitation, level, first.state, first.statePublic);
    if (!started) return toast(ctx, MESSAGES.started);
    await showGame(ctx, started, show);
  }

  if (hasBot(game)) {
    // "Play vs bot" on an invitation: show the levels, or start if there is only one.
    on(pattern('b', `${ID}:${VERSION}`), async (ctx, show) => {
      const invitation = await findInvitation(ctx);
      if (!invitation) return toast(ctx, MESSAGES.gone);
      const check = checkCreatorAction(invitation, ctx.from.id, Number(match(ctx, 2)));
      if (!check.ok) return refuse(ctx, invitation, check.reason);
      const single = singleLevel(game);
      if (single) return startBot(ctx, invitation, single, show);
      await ctx.answerCallbackQuery();
      await renderCallbackMessage(ctx, {
        text: levelText(game, invitation.players[0]?.displayName ?? '?'),
        keyboard: levelKeyboard(game, invitation),
      });
    });

    // Level chosen on an invitation: start vs bot.
    on(pattern('l', `${ID}:([enh]):${VERSION}`), async (ctx, show) => {
      const invitation = await findInvitation(ctx);
      const level = LEVEL_BY_CODE[match(ctx, 2)];
      if (!invitation || !level || !botLevelsOf(game).includes(level)) {
        return toast(ctx, MESSAGES.gone);
      }
      const check = checkCreatorAction(invitation, ctx.from.id, Number(match(ctx, 3)));
      if (!check.ok) return refuse(ctx, invitation, check.reason);
      await startBot(ctx, invitation, level, show);
    });
  }

  // First tap on an inline message: the game is created now (ADR 0006).
  on(pattern('i', `([jbenh]):${VERSION}`), async (ctx, show) => {
    const inlineMessageId = ctx.callbackQuery.inline_message_id;
    if (!inlineMessageId) return toast(ctx, MESSAGES.gone);
    const existing = await findGameByInlineMessage<State>(db, engine.type, botId, inlineMessageId);
    if (existing) return stale(ctx, existing);
    const action = match(ctx, 1);
    const creatorId = Number(match(ctx, 2));
    const isCreator = ctx.from.id === creatorId;
    if (isCreator) await upsertUser(db, ctx.from);
    const creatorName = await getUserName(db, creatorId);
    if (!creatorName) return alert(ctx, MESSAGES.expired);
    const common = {
      botId,
      gameType: engine.type,
      createdBy: creatorId,
      status: 'playing' as const,
      inlineMessageId,
      chatInstance: ctx.callbackQuery.chat_instance,
    };
    const creator = {
      seat: 0 as const,
      kind: 'human' as const,
      telegramUserId: creatorId,
      displayName: creatorName,
    };

    if (action === 'j') {
      if (isCreator) return alert(ctx, ownGameText(game));
      await upsertUser(db, ctx.from);
      const created = await createGame<State>(db, {
        ...common,
        mode: 'pvp',
        ...initial(),
        players: [
          creator,
          {
            seat: 1,
            kind: 'human',
            telegramUserId: ctx.from.id,
            displayName: displayName(ctx.from),
          },
        ],
      });
      if (!created) return toast(ctx, MESSAGES.started);
      return showGame(ctx, created, show);
    }

    // Only "Join" exists without a bot: no game of this type is ever vs bot.
    if (!hasBot(game)) return toast(ctx, MESSAGES.gone);
    if (!isCreator) return alert(ctx, MESSAGES.onlyCreator);
    const single = singleLevel(game);
    if (action === 'b' && !single) {
      await ctx.answerCallbackQuery();
      return renderCallbackMessage(ctx, {
        text: levelText(game, creatorName),
        keyboard: inlineLevelKeyboard(game, creatorId),
      });
    }

    const level = action === 'b' ? single : LEVEL_BY_CODE[action];
    if (!level || !botLevelsOf(game).includes(level)) return toast(ctx, MESSAGES.gone);
    const created = await createGame<State>(db, {
      ...common,
      mode: 'vs_bot',
      botLevel: level,
      ...initial(),
      players: [creator, { seat: 1, kind: 'bot', displayName: BOT_PLAYER_NAME }],
    });
    if (!created) return toast(ctx, MESSAGES.started);
    return showGame(ctx, created, show);
  });

  // Rematch on a finished game: a new round with the same players, in the same message. When the
  // bot starts it, its first move is in the same save.
  on(pattern('r', `${ID}:${VERSION}`), async (ctx, show) => {
    const current = await find(gameIdFromHex(match(ctx, 1)));
    if (!current) return toast(ctx, MESSAGES.gone);
    const check = checkRematch(current, ctx.from.id, Number(match(ctx, 2)));
    if (!check.ok) return refuse(ctx, current, check.reason);
    const saved = await saveGame(db, current, nextRound(engine, current));
    if (!saved) return toast(ctx, MESSAGES.stale);
    await showGame(ctx, saved, show);
  });

  game.register?.(bot, db);
}
