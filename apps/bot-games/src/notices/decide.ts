// What to do with a claimed turn notice (ADR 0018). Pure: the worker loads the game, its notice
// row and the players' presence, and carries out the decision.
import type { Seat } from '@xesmona/games';
import type { Game } from '../games/model';
import { NOTICE_COOLDOWN_S, NOTICE_DELAY_S, PRESENCE_FRESH_S } from './config';
import type { NoticeState } from './store';

export type NextStep =
  /** The game changed after the claim: the newer change has its own schedule. */
  | { kind: 'skip' }
  /** Nothing left to do for this game (over, or not a two-player game). */
  | { kind: 'drop' }
  /** Look again in `seconds`. */
  | { kind: 'wait'; seconds: number }
  /** Nobody to notify for this change. */
  | { kind: 'idle' }
  | { kind: 'send'; seats: Seat[] };

export interface Decision {
  /** The live notice no longer applies: delete it from the chat first. */
  deleteLive: boolean;
  next: NextStep;
}

export interface DecideInput {
  notice: NoticeState;
  game: Pick<Game<unknown>, 'version' | 'status' | 'mode' | 'players' | 'clock'>;
  /** The seats the game waits on (`awaitingSeats` with the game's engine). */
  awaiting: readonly Seat[];
  /** When each player was last seen in the game, by Telegram user id. */
  seenAt: ReadonlyMap<number, Date>;
  now: Date;
}

const secondsBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / 1000;

export function decide(input: DecideInput): Decision {
  if (input.game.clock)
    return decideCompetitive(input.notice, input.game.clock, input.game.version);
  return decideTurn(input);
}

/**
 * A competitive game (ADR 0019) gets no turn notices: the clock already presses. In its lobby
 * only the creator (seat 0) is mentioned, at once: the joiner has just tapped Join, and ADR 0018's
 * delay and cooldown would bring the notice after a 2-minute lobby is over. One notice per lobby,
 * deleted when the creator is ready (tapped "Ready" or placed their fleet) or the lobby ends.
 * No presence check: a waiting invitation has no Open game button, so the creator can't be
 * watching yet.
 */
function decideCompetitive(
  notice: NoticeState,
  clock: NonNullable<Game<unknown>['clock']>,
  version: number,
): Decision {
  const creatorReady = clock.lobby?.ready.includes(0) ?? true;
  const decision = (next: NextStep): Decision => ({
    deleteLive: notice.live !== null && creatorReady,
    next,
  });
  if (notice.version !== version) return decision({ kind: 'skip' });
  if (!clock.lobby) return decision({ kind: 'drop' });
  if (creatorReady || notice.live) return decision({ kind: 'idle' });
  return decision({ kind: 'send', seats: [0] });
}

function decideTurn({ notice, game, awaiting, seenAt, now }: DecideInput): Decision {
  const playing = game.status === 'playing' && game.mode === 'pvp';
  // A notice stays while a player it mentions is still awaited (they haven't moved).
  const deleteLive =
    notice.live !== null &&
    (!playing || !notice.live.seats.some((seat) => awaiting.includes(seat)));
  const decision = (next: NextStep): Decision => ({ deleteLive, next });

  if (notice.version !== game.version) return decision({ kind: 'skip' });
  if (!playing) return decision({ kind: 'drop' });

  const wait = NOTICE_DELAY_S - secondsBetween(notice.changedAt, now);
  if (wait > 0) return decision({ kind: 'wait', seconds: wait });

  // Awaited humans who aren't watching the game.
  const absent = awaiting.filter((seat) => {
    const player = game.players.find((p) => p.seat === seat);
    if (player?.kind !== 'human' || player.telegramUserId === null) return false;
    const seen = seenAt.get(player.telegramUserId);
    return !seen || secondsBetween(seen, now) >= PRESENCE_FRESH_S;
  });
  if (absent.length === 0) return decision({ kind: 'idle' });

  // Out of their cooldown now; the others wait for theirs, so no turn goes without a notice.
  const cooldownLeft = (seat: Seat) => {
    const last = notice.notifiedAt[seat];
    return last ? NOTICE_COOLDOWN_S - secondsBetween(last, now) : 0;
  };
  const ready = absent.filter((seat) => cooldownLeft(seat) <= 0);
  if (ready.length > 0) return decision({ kind: 'send', seats: ready });
  return decision({ kind: 'wait', seconds: Math.min(...absent.map(cooldownLeft)) });
}
