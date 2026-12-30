// The match on screen lags the one the server has: a shot plays out before its result shows. These
// are the rules Cap Sumo and Cap Golf share; Cap Football has its own (caps/playback.ts), with
// goals and timeouts.
import type { Seat, TurnState } from '@xesmona/games';
import type { GameSnapshot } from '@xesmona/games/api';
import type { PresentationEvent } from '../games/useGame';

type Pieces = readonly ({ x: number; y: number } | null)[];
interface Board extends TurnState {
  /** Shots played in the round. */
  shots: number;
}
interface Shot {
  seat: Seat;
  /** Which of the seat's caps, where it has several. */
  cap?: number;
  dx: number;
  dy: number;
  /** What was on the board before it. */
  before: Pieces;
}

/** The shot to play to reach `target`. */
export interface Clip<State, S> {
  target: GameSnapshot<State>;
  shot: S;
  /** The bot's: its cap is highlighted first. */
  bot: boolean;
  /** The bot's first shot of a round it starts (`enter`). */
  opening?: true;
}
export interface Playback<State, S> {
  shown: GameSnapshot<State>;
  queue: Clip<State, S>[];
  /** A shot was refused: nothing can be played until a fresh snapshot arrives. */
  recovering: boolean;
}
export type Action<State, S> = PresentationEvent<State> | { type: 'complete'; shot: S };

/** What each game knows of its saved shots. */
export interface SavedShots<State, S> {
  /** What is on the board: the caps and, in Cap Golf, the balls. */
  piecesOf: (state: State) => Pieces;
  last: (state: State) => S | null;
  /** The board before the only shot of a round. */
  beforeFirst: (state: State, shot: S) => State;
  /**
   * The shots that lead from one board to a later one, in order, each with the board it leaves.
   * Null if they aren't all saved or don't follow from it.
   */
  between: (from: State, to: State) => { shot: S; state: State }[] | null;
}

export const samePieces = (a: Pieces, b: Pieces) =>
  a.length === b.length && a.every((p, i) => p?.x === b[i]?.x && p?.y === b[i]?.y);

const sameShot = (a: Shot | null, b: Shot | null) =>
  a !== null &&
  b !== null &&
  a.seat === b.seat &&
  a.cap === b.cap &&
  a.dx === b.dx &&
  a.dy === b.dy &&
  samePieces(a.before, b.before);

export function shotPlayback<State extends Board, S extends Shot>(saved: SavedShots<State, S>) {
  type Snapshot = GameSnapshot<State>;
  type View = Playback<State, S>;

  const isBot = ({ players }: Snapshot, seat: Seat) =>
    players.some((p) => p.seat === seat && p.kind === 'bot');

  const open = (shown: Snapshot): View => ({ shown, queue: [], recovering: false });

  /**
   * A round seen for the first time. If the bot started it and nobody has shot since, its shot is
   * still to be seen: the board before it, and the shot to play. Otherwise, the board as it is.
   */
  function enter(target: Snapshot): View {
    const { state } = target;
    const shot = saved.last(state);
    if (target.status !== 'playing' || state.shots !== 1 || !shot || !isBot(target, shot.seat))
      return open(target);
    return {
      shown: { ...target, state: saved.beforeFirst(state, shot) },
      queue: [{ target, shot, bot: true, opening: true }],
      recovering: false,
    };
  }

  /** Follows shots rather than versions: confirmations and other changes aren't new shots. */
  function playback(current: View, event: Action<State, S>): View {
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
    // A rematch while the match is open.
    if (next.round !== tail.round && !recovering) return enter(next);
    if (event.type === 'refresh') {
      // Connecting asks for the same board again, which must not cut the bot's first shot.
      if (queue[0]?.opening && next.version === tail.version && next.status === 'playing')
        return current;
      // The same board: keep its object, because a new one ends the player's drag.
      const unchanged =
        !queue.length &&
        !recovering &&
        next.round === shown.round &&
        next.version === shown.version &&
        next.status === 'playing' &&
        next.state.shots === shown.state.shots &&
        samePieces(saved.piecesOf(next.state), saved.piecesOf(shown.state));
      return open(unchanged ? { ...next, state: shown.state } : next);
    }
    if (recovering || next.status === 'expired') return open(next);
    const a = tail.state,
      b = next.state;
    if (b.shots === a.shots) {
      if (!queue.length || !sameShot(saved.last(a), saved.last(b))) return open(next);
      // The answer to a prediction still playing: keep the clip and its timeline.
      const clip = queue.at(-1)!;
      return {
        shown,
        queue: [...queue.slice(0, -1), { ...clip, target: next }],
        recovering: false,
      };
    }
    const shots = b.shots > a.shots ? saved.between(a, b) : null;
    if (!shots?.length) return open(next);
    const clips = shots.map(({ shot, state }, i) => ({
      // Only the last one leaves the match as the server has it, which may be its end.
      target:
        i === shots.length - 1
          ? next
          : { ...next, state, status: 'playing' as const, result: null, winnerSeat: null },
      shot,
      bot: isBot(next, shot.seat),
    }));
    return { ...current, queue: [...queue, ...clips] };
  }

  return { open, enter, playback };
}
