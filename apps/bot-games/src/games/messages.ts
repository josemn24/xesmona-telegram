// Keeping a game's chat message in step with the game from the bot's handlers, when a
// Telegram call or a save fails halfway. Renders themselves are in ./render (ADR 0010).
import type { Db } from '@xesmona/contracts';
import type { CallbackQueryContext, CommandContext, Context } from 'grammy';
import type { GameView } from './render';
import type { Game } from './model';
import { attachMessage, enqueueRender } from './store';

/**
 * Answers a callback whose change is already saved. Answering fails when it comes too late
 * (Telegram only accepts answers for a short while) or on network errors, and that must not
 * skip the render that follows: the message would keep the old buttons and every tap on them
 * would be stale.
 */
export async function answerAfterCommit(ctx: Context, text?: string): Promise<void> {
  await ctx
    .answerCallbackQuery(text === undefined ? undefined : { text })
    .catch((error: unknown) => {
      console.warn('[games] could not answer callback', error);
    });
}

/**
 * A tap on an old version. If the message is behind the game (its render was lost), queue a
 * redraw. The queue rather than an edit here: when the tap lost a race, the winner's render
 * is still on its way, and the worker skips games already rendered, so it costs no extra edit.
 */
export async function redrawIfBehind(db: Db, game: Game<unknown>): Promise<void> {
  if (!game.message || (game.renderedVersion ?? -1) >= game.version) return;
  await enqueueRender(db, game.id).catch((error: unknown) => {
    console.error('[games] could not queue redraw', game.id, error);
  });
}

/**
 * Links an invitation whose message was never saved (see `postInvitation`) to the message the
 * tap came from: the invitation's buttons exist only on that message. Returns the game with
 * its message.
 */
export async function attachFromCallback<State>(
  db: Db,
  ctx: CallbackQueryContext<Context>,
  game: Game<State>,
): Promise<Game<State>> {
  const message = ctx.callbackQuery.message;
  if (game.message || !message) return game;
  const thread =
    'is_topic_message' in message && message.is_topic_message
      ? message.message_thread_id
      : undefined;
  await attachMessage(db, game.id, message.chat.id, message.message_id, thread);
  console.warn('[games] attached invitation message from a tap', game.id);
  return {
    ...game,
    message: { chatId: message.chat.id, messageId: message.message_id, threadId: thread ?? null },
  };
}

/**
 * Creates a game and posts its invitation in reply to a command, in the command's forum topic.
 * The webhook answers 200 even when this fails, so Telegram won't redeliver the command: if
 * anything fails before the invitation is posted, the user is told. If saving the message id
 * fails after posting, the first tap on the invitation attaches it (`attachFromCallback`).
 */
export async function postInvitation<State>(
  ctx: CommandContext<Context>,
  db: Db,
  errorText: string,
  create: () => Promise<Game<State> | undefined>,
  invitation: (game: Game<State>) => GameView,
): Promise<void> {
  const thread = ctx.msg.is_topic_message ? ctx.msg.message_thread_id : undefined;
  const inThread = thread !== undefined ? { message_thread_id: thread } : {};
  let game: Game<State> | undefined;
  let posted: { chat: { id: number }; message_id: number };
  try {
    game = await create();
    if (!game) throw new Error('create_game returned no game');
    const view = invitation(game);
    posted = await ctx.reply(view.text, { reply_markup: view.keyboard, ...inThread });
  } catch (error) {
    await ctx.reply(errorText, inThread).catch(() => undefined);
    throw error;
  }
  try {
    await attachMessage(db, game.id, posted.chat.id, posted.message_id, thread);
  } catch (error) {
    console.error('[games] could not save the invitation message; a tap will attach it', error);
  }
}
