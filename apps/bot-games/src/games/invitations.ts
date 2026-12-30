// The invitation lifecycle of every game in the chat: the command, joining, "Play vs bot" and
// its levels, the first tap on an inline message and the rematch (ADR 0005, ADR 0006). Each
// game describes itself with a `ChatGame`; its buttons carry `<prefix><action>:…` (ADR 0006).
import type { Db } from '@xesmona/contracts';
import {
  BOT_LEVELS,
  startingSeat,
  statePublic,
  type BotLevel,
  type GameEngine,
  type Seat,
  type TurnState,
} from '@xesmona/games';
import { gameIdFromHex, gameIdToHex } from '@xesmona/games/api';
import {
  formatTimeControl,
  lobbyKind,
  timeControlFor,
  timeoutRuleFor,
  type ClockSnapshot,
} from '@xesmona/games/clock';
import { InlineKeyboard, type Bot } from 'grammy';
import type { InlineQueryResult } from 'grammy/types';
import {
  LEVEL_BY_CODE,
  LEVEL_CODES,
  LEVEL_LABELS,
  alert,
  callbackData,
  match,
  onCallback,
  toast,
  type CallbackCtx,
} from './callback';
import { answerAfterCommit, attachFromCallback, postInvitation, redrawIfBehind } from './messages';
import { renderCallbackMessage, renderGame, type GameView } from './render';
import { BOT_PLAYER_NAME, displayName, humanSeat, type Game } from './model';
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
import {
  MESSAGES,
  cancelledText,
  commandTip,
  competitiveLine,
  expiredInvitationText,
  inlineTexts,
  invitationText,
  levelText,
  lobbyText,
  noMiniAppText,
  ownGameText,
  playAgainHint,
  wonOnTimeText,
  decidedOnTimeText,
} from './texts';

/** A game the bot offers in chats. */
export interface ChatGame<State extends TurnState> {
  engine: GameEngine<State, unknown, string>;
  /** In texts: "… wants to play <name>". */
  name: string;
  /** The command that posts an invitation, without the slash. */
  command: string;
  /** Other commands that do the same; texts only mention `command`. */
  aliases?: readonly string[];
  /** Starts every callback_data of the game (ADR 0006): `<prefix>j:…`, `<prefix>r:…`. */
  prefix: string;
  /** The chat message of a started game. A Mini App game's needs the Mini App URL. */
  play:
    | { miniApp: false; view(game: Game<State>): GameView }
    | { miniApp: true; view(game: Game<State>, miniAppUrl: string): GameView };
  /** The bot levels offered, all of them by default. With one, "Play vs bot" starts at once. */
  botLevels?: readonly BotLevel[];
  /** Callbacks only this game has (tic-tac-toe's moves). */
  register?(bot: Bot, db: Db): void;
  /**
   * What a turn notice asks `seats` to do, when it isn't "it's your turn" (ADR 0018): Sink the
   * Fleet's setup asks them to place their fleet.
   */
  noticePhrase?(state: State, seats: readonly Seat[]): string | undefined;
  /**
   * What a competitive lobby waits for in a game whose setup is its lobby: "Waiting for both
   * players to <setupLobby>". Sink the Fleet: "place their fleets".
   */
  setupLobby?: string;
}

/** What the keyboards need to know about a game. */
type Buttons = Pick<ChatGame<TurnState>, 'prefix' | 'botLevels'> & {
  engine: { type: string; chooseMove?: unknown };
};

/** Games without `chooseMove` have no bot: nobody can start one vs bot (ADR 0012). */
export const hasBot = (game: Buttons) => game.engine.chooseMove !== undefined;

export const botLevelsOf = (game: Pick<Buttons, 'botLevels'>) => game.botLevels ?? BOT_LEVELS;

/** The level when the game offers only one: there is nothing to pick. */
export const singleLevel = (game: Pick<Buttons, 'botLevels'>): BotLevel | undefined => {
  const levels = botLevelsOf(game);
  return levels.length === 1 ? levels[0] : undefined;
};

// --- Keyboards -------------------------------------------------------------------------

/**
 * Competitive games are only for invitations posted by the command in a group (ADR 0019): the
 * same rule as `set_time_control` (a group chat's id is negative). Inline messages never are.
 */
export const inGroup = (game: Game<unknown>) =>
  game.message !== null && 'chatId' in game.message && game.message.chatId < 0;

/**
 * Waiting invitation from the game's command. `competitive` adds the button that switches the
 * mode (ADR 0019), for a game type that has a preset, on an invitation posted in a group.
 */
export function invitationKeyboard(
  game: Buttons,
  invitation: Game<unknown>,
  { competitive = false }: { competitive?: boolean } = {},
): InlineKeyboard {
  const id = gameIdToHex(invitation.id);
  const keyboard = new InlineKeyboard().text(
    '✋ Join',
    callbackData(`${game.prefix}j`, id, invitation.version),
  );
  if (hasBot(game)) {
    keyboard.text('🤖 Play vs bot', callbackData(`${game.prefix}b`, id, invitation.version));
  }
  if (competitive && timeControlFor(game.engine.type)) {
    keyboard
      .row()
      .text(
        invitation.clock ? '⏱ Casual' : '⏱ Competitive',
        callbackData(`${game.prefix}c`, id, invitation.version),
      );
  }
  return keyboard;
}

export function levelKeyboard(game: Buttons, invitation: Game<unknown>): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  for (const level of botLevelsOf(game)) {
    keyboard.text(
      LEVEL_LABELS[level],
      callbackData(
        `${game.prefix}l`,
        gameIdToHex(invitation.id),
        LEVEL_CODES[level],
        invitation.version,
      ),
    );
  }
  return keyboard;
}

/**
 * Inline messages have no game until the first tap (ADR 0006), so their buttons carry the
 * creator's Telegram id instead of a game id.
 */
export function inlineInvitationKeyboard(game: Buttons, creatorId: number): InlineKeyboard {
  const keyboard = new InlineKeyboard().text(
    '✋ Join',
    callbackData(`${game.prefix}i`, 'j', creatorId),
  );
  if (!hasBot(game)) return keyboard;
  return keyboard.text('🤖 Play vs bot', callbackData(`${game.prefix}i`, 'b', creatorId));
}

export function inlineLevelKeyboard(game: Buttons, creatorId: number): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const single = singleLevel(game);
  if (single) {
    return keyboard.text(
      '🤖 Start',
      callbackData(`${game.prefix}i`, LEVEL_CODES[single], creatorId),
    );
  }
  for (const level of botLevelsOf(game)) {
    keyboard.text(
      LEVEL_LABELS[level],
      callbackData(`${game.prefix}i`, LEVEL_CODES[level], creatorId),
    );
  }
  return keyboard;
}

/** The rematch button's data, for a game's own end-of-game keyboard. */
export const rematchData = (prefix: string, game: Game<unknown>) =>
  callbackData(`${prefix}r`, gameIdToHex(game.id), game.version);

/** Direct link that opens a game in the Mini App (`startapp` = game id, ADR 0007). */
export const miniAppGameLink = (miniAppUrl: string, gameId: string) =>
  `${miniAppUrl}?startapp=${gameIdToHex(gameId)}`;

/**
 * A started Mini App game: open it in the Mini App; once finished or expired, also a rematch,
 * except for a competitive game, which has none (ADR 0019).
 */
export function miniAppGameKeyboard(
  prefix: string,
  game: Game<unknown>,
  miniAppUrl: string,
): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const over = game.status === 'finished' || game.status === 'expired';
  if (over && !game.clock) keyboard.text('🔁 Rematch', rematchData(prefix, game)).row();
  return keyboard.url(
    over ? '🎮 See the board' : '🎮 Open game',
    miniAppGameLink(miniAppUrl, game.id),
  );
}

// --- Messages ---------------------------------------------------------------------------

/**
 * The game's chat message for any status, or undefined when the game can't be played here (a
 * Mini App game without a Mini App URL). Also used by the render worker.
 */
export function chatView<State extends TurnState>(
  game: ChatGame<State>,
  miniAppUrl: string | undefined,
): ((current: Game<State>) => GameView) | undefined {
  const { play } = game;
  let started: (current: Game<State>) => GameView;
  if (!play.miniApp) started = (current) => play.view(current);
  else if (miniAppUrl) started = (current) => play.view(current, miniAppUrl);
  else return undefined;

  return (current) => {
    if (current.status === 'waiting') {
      return {
        text: invitationText(game, current.players[0]?.displayName ?? '?', current.clock),
        keyboard: invitationKeyboard(game, current, { competitive: inGroup(current) }),
      };
    }
    if (current.status === 'expired' && current.mode === null) {
      return { text: expiredInvitationText(game), keyboard: new InlineKeyboard() };
    }
    if (current.clock && miniAppUrl) {
      return competitiveView(game, current, current.clock, started, miniAppUrl);
    }
    return started(current);
  };
}

/**
 * A joined competitive game's message (ADR 0019): its lobby, a cancelled lobby, or the game's own
 * message with the preset in play and, once over, how it ended and how to play again.
 */
function competitiveView<State extends TurnState>(
  game: ChatGame<State>,
  current: Game<State>,
  clock: ClockSnapshot,
  started: (current: Game<State>) => GameView,
  miniAppUrl: string,
): GameView {
  const preset = formatTimeControl(clock.timeControl);
  const name = (seat: Seat) => current.players.find((p) => p.seat === seat)?.displayName ?? '…';
  const players = [name(0), name(1)] as const;
  if (clock.lobby) {
    return {
      text: lobbyText(
        game,
        preset,
        players,
        lobbyKind(game.engine) === 'setup' ? (game.setupLobby ?? 'finish their setup') : null,
      ),
      keyboard: new InlineKeyboard().url('🎮 Open game', miniAppGameLink(miniAppUrl, current.id)),
    };
  }
  if (clock.endReason === 'cancelled') {
    return {
      text: `${game.name}\n${players[0]} vs ${players[1]}\n\n${cancelledText(game)}`,
      keyboard: miniAppGameKeyboard(game.prefix, current, miniAppUrl),
    };
  }
  const view = started(current);
  const footer =
    current.status === 'playing'
      ? competitiveLine(preset)
      : [endedOnTimeText(game, current, clock, name), playAgainHint(game)]
          .filter(Boolean)
          .join('\n');
  return { ...view, text: `${view.text}\n\n${footer}` };
}

/** How the clock ended a game, or undefined when it didn't or the game's own message says it. */
function endedOnTimeText<State extends TurnState>(
  game: ChatGame<State>,
  { winnerSeat }: Game<State>,
  { endReason, timeControl }: ClockSnapshot,
  name: (seat: Seat) => string,
): string | undefined {
  if (endReason !== 'flag' || winnerSeat === null) return undefined;
  if (!timeoutRuleFor(game.engine, timeControl)) return wonOnTimeText(name(winnerSeat));
  // Running out of time gave the deciding goal (ADR 0024), not the game. Without time added it
  // ended the game, and the engine's state has the reason (chess, ADR 0026).
  return timeControl.timeoutBonusMs ? decidedOnTimeText : undefined;
}

/** Lowercase words without accents: "Rock, paper, scissors" → ["rock", "paper", "scissors"]. */
const words = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Whether the text typed after @bot asks for this game: every word typed starts a word of its
 * name or one of its commands ("wall" finds Walls and Wall Race, "three" finds tic-tac-toe). An
 * empty query matches every game.
 */
export function matchesInlineQuery(
  game: Pick<ChatGame<TurnState>, 'name' | 'command' | 'aliases'>,
  query: string,
): boolean {
  const known = words([game.name, game.command, ...(game.aliases ?? [])].join(' '));
  return words(query).every((typed) => known.some((word) => word.startsWith(typed)));
}

/**
 * Whether the text typed after @bot is exactly one of the game's commands ("fleet", "/fleet"):
 * the inline twin of sending the command, which finds a game that isn't announced (ADR 0025).
 */
export function isCommandQuery(
  game: Pick<ChatGame<TurnState>, 'command' | 'aliases'>,
  query: string,
): boolean {
  const typed = query.trim().toLowerCase().replace(/^\//, '');
  return [game.command, ...(game.aliases ?? [])].includes(typed);
}

/**
 * The game's entry in the bot's inline results; none when it can't be played here. One per game:
 * the message offers "Play vs bot" when available. `chatType` is where the query comes from
 * (`inline_query.chat_type`): asked from a group, a Mini App game's challenge carries a tip to
 * use the command instead, since inline games get no turn reminders (ADR 0018).
 */
export function inlineResults<State extends TurnState>(
  game: ChatGame<State>,
  miniAppUrl: string | undefined,
  player: string,
  userId: number,
  chatType?: string,
): InlineQueryResult[] {
  if (!chatView(game, miniAppUrl)) return [];
  const texts = inlineTexts(game);
  const tip =
    game.play.miniApp && (chatType === 'group' || chatType === 'supergroup')
      ? commandTip(game)
      : undefined;
  return [
    {
      type: 'article',
      id: `${game.prefix}-challenge`,
      title: texts.title,
      description: tip ?? texts.description,
      input_message_content: {
        message_text: invitationText(game, player) + (tip ? `\n\n${tip}` : ''),
      },
      reply_markup: inlineInvitationKeyboard(game, userId),
    },
  ];
}

// --- Handlers ---------------------------------------------------------------------------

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
    if (invitation.status !== 'waiting') return toast(ctx, MESSAGES.started);
    if (ctx.from.id === invitation.createdBy) return alert(ctx, ownGameText(game));
    if (Number(match(ctx, 2)) !== invitation.version) return stale(ctx, invitation);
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
      if (invitation.status !== 'waiting') return toast(ctx, MESSAGES.started);
      if (ctx.from.id !== invitation.createdBy) return alert(ctx, MESSAGES.onlyCreator);
      if (Number(match(ctx, 2)) !== invitation.version) return stale(ctx, invitation);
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
      if (invitation.status !== 'waiting') return toast(ctx, MESSAGES.started);
      if (ctx.from.id !== invitation.createdBy) return alert(ctx, MESSAGES.onlyCreator);
      if (Number(match(ctx, 2)) !== invitation.version) return stale(ctx, invitation);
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
      if (invitation.status !== 'waiting') return toast(ctx, MESSAGES.started);
      if (ctx.from.id !== invitation.createdBy) return alert(ctx, MESSAGES.onlyCreator);
      if (Number(match(ctx, 3)) !== invitation.version) return stale(ctx, invitation);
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
    if (humanSeat(current, ctx.from.id) === undefined) return alert(ctx, MESSAGES.notPlayer);
    if (Number(match(ctx, 2)) !== current.version) return stale(ctx, current);
    if (current.status !== 'finished' && current.status !== 'expired') {
      return toast(ctx, MESSAGES.notOver);
    }
    // Each competitive game is its own agreement (ADR 0019); `save_game` refuses it too.
    if (current.clock) return toast(ctx, MESSAGES.noRematch);
    const saved = await saveGame(db, current, nextRound(engine, current));
    if (!saved) return toast(ctx, MESSAGES.stale);
    await showGame(ctx, saved, show);
  });

  game.register?.(bot, db);
}
