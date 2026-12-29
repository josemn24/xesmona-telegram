// The match on screen lags the one the server has: a shot plays out before its result shows. As in
// Cap Football (caps/playback.ts), without a ball, goals or timeouts.
import type { GameSnapshot } from '@xesmona/games/api';
import type { Caps, LastShot, State } from '@xesmona/games/cap-sumo';
import type { PresentationEvent } from '../games/useGame';

export type Snapshot = GameSnapshot<State>;
/** The shot to play to reach `target`. */
export interface Clip {
  target: Snapshot;
  shot: LastShot;
  /** The bot's: its cap is highlighted first. */
  bot: boolean;
}
export interface Playback {
  shown: Snapshot;
  queue: Clip[];
  /** A shot was refused: nothing can be played until a fresh snapshot arrives. */
  recovering: boolean;
}
export type Action = PresentationEvent<State> | { type: 'complete'; shot: LastShot };

export const open = (shown: Snapshot): Playback => ({ shown, queue: [], recovering: false });

const sameCaps = (a: Caps, b: Caps) =>
  a.length === b.length && a.every((p, i) => p?.x === b[i]?.x && p?.y === b[i]?.y);

const sameShot = (a: LastShot | null, b: LastShot | null) =>
  a !== null &&
  b !== null &&
  a.seat === b.seat &&
  a.cap === b.cap &&
  a.dx === b.dx &&
  a.dy === b.dy &&
  sameCaps(a.before, b.before);

/** Follows shots rather than versions: confirmations and other changes aren't new shots. */
export function playback(current: Playback, event: Action): Playback {
  const { shown, queue, recovering } = current;
  if (event.type === 'complete') {
    const active = queue[0];
    if (!active || active.shot !== event.shot) return current;
    return { shown: active.target, queue: queue.slice(1), recovering: false };
  }
  const next = event.snapshot;
  const tail = queue.at(-1)?.target ?? shown;
  if (next.round < tail.round || next.version < tail.version) return current;
  if (event.type === 'rejected') return { ...open(next), recovering: true };
  if (event.type === 'refresh') {
    // The same board: keep its object, because a new one ends the player's drag.
    const unchanged =
      !queue.length &&
      !recovering &&
      next.round === shown.round &&
      next.version === shown.version &&
      next.status === 'playing' &&
      next.state.shots === shown.state.shots &&
      sameCaps(next.state.caps, shown.state.caps);
    return open(unchanged ? { ...next, state: shown.state } : next);
  }
  if (recovering || next.round !== tail.round || next.status === 'expired') return open(next);
  const a = tail.state,
    b = next.state;
  if (b.shots === a.shots) {
    if (!queue.length || !sameShot(a.last, b.last)) return open(next);
    // The answer to a prediction still playing: keep the clip and its timeline.
    const clip = queue.at(-1)!;
    return { shown, queue: [...queue.slice(0, -1), { ...clip, target: next }], recovering: false };
  }
  const shot = b.last;
  if (!shot || b.shots !== a.shots + 1 || shot.seat !== a.turn || !sameCaps(a.caps, shot.before))
    return open(next);
  const bot = next.players.some((p) => p.seat === shot.seat && p.kind === 'bot');
  return { ...current, queue: [...queue, { target: next, shot, bot }] };
}
