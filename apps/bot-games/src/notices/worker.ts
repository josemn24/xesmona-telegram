// Sends and deletes turn notices in groups (ADR 0018). The trigger on `games` records every
// change of an in-scope game; this job, run by the bot's worker after the renders, claims the
// due rows, decides with the game's engine (./decide) and talks to Telegram. Like renders, it
// never throws into the worker and respects the chat's cooldown after a 429 (ADR 0008).
import type { Db } from '@xesmona/contracts';
import { awaitingSeats, type Seat, type TurnState } from '@xesmona/games';
import { lobbyKind } from '@xesmona/games/clock';
import { InlineKeyboard, type Api } from 'grammy';
import type { ChatGame } from '../games/chat-game';
import { miniAppGameLink } from '../games/keyboards';
import type { Game, MessageRef } from '../games/model';
import { chatKey, classify, cooldownLeft, retryDelaySeconds, startCooldown } from '../games/render';
import { loadGame } from '../games/store';
import { MAX_NOTICE_ATTEMPTS } from './config';
import { decide } from './decide';
import {
  claimNotices,
  dropNotice,
  loadMentionUsers,
  loadPresence,
  noticeDeleted,
  noticeSent,
  rescheduleNotice,
  type NoticeState,
} from './store';
import { DEFAULT_NOTICE_PHRASE, OPEN_GAME_BUTTON, lobbyNoticeText, noticeText } from './texts';

type ChatMessage = Extract<MessageRef, { chatId: number }>;

/** The games whose notices this job sends: the Mini App games, by type. */
export type NoticeGames = ReadonlyMap<string, ChatGame<TurnState>>;

export interface NoticeOptions {
  games: NoticeGames;
  miniAppUrl: string;
  now?: () => Date;
}

/** A user who is no longer in the group gets no mention. Unknown: assume they are. */
async function isMember(api: Api, chatId: number, userId: number): Promise<boolean> {
  try {
    const member = await api.getChatMember(chatId, userId);
    return member.status !== 'left' && member.status !== 'kicked';
  } catch (error) {
    const outcome = classify(error);
    // "user not found" and similar: not a member. Anything else: don't hold the notice back.
    return outcome.kind !== 'permanent';
  }
}

/** Deletes a notice from the chat; one that can't be deleted anymore is forgotten too. */
async function deleteLive(api: Api, db: Db, gameId: string, chatId: number, messageId: number) {
  await api.deleteMessage(chatId, messageId).catch((error: unknown) => {
    console.warn('[notices] could not delete notice', gameId, classify(error).kind);
  });
  await noticeDeleted(db, gameId, messageId);
}

async function send(
  api: Api,
  db: Db,
  { miniAppUrl }: NoticeOptions,
  chatGame: ChatGame<TurnState>,
  game: Game<TurnState>,
  message: ChatMessage,
  notice: NoticeState,
  candidates: readonly Seat[],
): Promise<void> {
  const key = chatKey(message);
  const wait = cooldownLeft(key);
  if (wait > 0) return rescheduleNotice(db, game.id, notice.version, wait);

  const players = candidates.flatMap((seat) => {
    const player = game.players.find((p) => p.seat === seat);
    return player?.telegramUserId ? [{ seat, userId: player.telegramUserId }] : [];
  });
  const members = [];
  for (const player of players) {
    if (await isMember(api, message.chatId, player.userId)) members.push(player);
  }
  const users = await loadMentionUsers(
    db,
    members.map((m) => m.userId),
  );
  const mentioned = members.filter((m) => users.some((u) => u.id === m.userId));
  if (mentioned.length === 0) return rescheduleNotice(db, game.id, notice.version, null);
  const seats = mentioned.map((m) => m.seat);

  const others = game.players.filter((p) => !seats.includes(p.seat));
  const mentionedUsers = mentioned.flatMap((m) => users.filter((u) => u.id === m.userId));
  const lobbyUser = game.clock?.lobby ? mentionedUsers[0] : undefined;
  // A competitive lobby mentions only its creator, and says who joined (ADR 0019).
  const text = lobbyUser
    ? lobbyNoticeText({
        gameName: chatGame.name,
        user: lobbyUser,
        joinedName: others[0]?.displayName ?? '?',
        setup: lobbyKind(chatGame.engine) === 'setup',
      })
    : noticeText({
        gameName: chatGame.name,
        users: mentionedUsers,
        phrase: chatGame.noticePhrase?.(game.state, seats) ?? DEFAULT_NOTICE_PHRASE,
        joinedName: notice.isStart && others.length === 1 ? others[0]?.displayName : undefined,
      });

  // One live notice per game: the previous one goes first.
  if (notice.live) await deleteLive(api, db, game.id, message.chatId, notice.live.messageId);

  try {
    const sent = await api.sendMessage(message.chatId, text, {
      parse_mode: 'HTML',
      ...(message.threadId !== null && { message_thread_id: message.threadId }),
      reply_parameters: { message_id: message.messageId, allow_sending_without_reply: true },
      reply_markup: new InlineKeyboard().url(
        OPEN_GAME_BUTTON,
        miniAppGameLink(miniAppUrl, game.id),
      ),
    });
    await noticeSent(db, game.id, notice.version, seats, sent.message_id);
  } catch (error) {
    const outcome = classify(error);
    const giveUp = notice.attempts + 1 >= MAX_NOTICE_ATTEMPTS;
    switch (outcome.kind) {
      case 'rate_limited':
        console.warn(`[notices] 429 in ${key}: retry after ${outcome.retryAfter} s`, game.id);
        startCooldown(key, outcome.retryAfter);
        return rescheduleNotice(
          db,
          game.id,
          notice.version,
          giveUp ? null : outcome.retryAfter,
          true,
        );
      case 'permanent':
        // Bot removed, can't write, bad request: the next change of the game tries again.
        console.warn('[notices] giving up on notice', game.id, outcome.error);
        return rescheduleNotice(db, game.id, notice.version, null, true);
      default:
        console.warn('[notices] send failed, will retry', game.id, error);
        return rescheduleNotice(
          db,
          game.id,
          notice.version,
          giveUp ? null : retryDelaySeconds(notice.attempts),
          true,
        );
    }
  }
}

async function processNotice(api: Api, db: Db, options: NoticeOptions, notice: NoticeState) {
  const game = (await loadGame(db, notice.gameId)) as Game<TurnState> | undefined;
  const chatGame = game && options.games.get(game.gameType);
  const message = game?.message;
  if (!game || !chatGame || !message || 'inlineMessageId' in message) {
    return dropNotice(db, notice.gameId, notice.version);
  }

  const awaiting = game.status === 'playing' ? awaitingSeats(chatGame.engine, game.state) : [];
  const decision = decide({
    notice,
    game,
    awaiting,
    seenAt: await loadPresence(db, game.id),
    now: (options.now ?? (() => new Date()))(),
  });

  let current = notice;
  if (decision.deleteLive && notice.live) {
    await deleteLive(api, db, game.id, message.chatId, notice.live.messageId);
    current = { ...notice, live: null };
  }

  const { next } = decision;
  switch (next.kind) {
    case 'skip':
      return;
    case 'drop':
      return dropNotice(db, game.id, notice.version);
    case 'wait':
      return rescheduleNotice(db, game.id, notice.version, next.seconds);
    case 'idle':
      return rescheduleNotice(db, game.id, notice.version, null);
    case 'send':
      return send(api, db, options, chatGame, game, message, current, next.seats);
  }
}

/** Handles the due turn notices once. Returns how many it claimed. */
export async function processNotices(api: Api, db: Db, options: NoticeOptions): Promise<number> {
  const due = await claimNotices(db);
  for (const notice of due) {
    try {
      await processNotice(api, db, options, notice);
    } catch (error) {
      // The lease runs out and the row comes back to be tried again.
      console.error('[notices] could not handle notice', notice.gameId, error);
    }
  }
  return due.length;
}
