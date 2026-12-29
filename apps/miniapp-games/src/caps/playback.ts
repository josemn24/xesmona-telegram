import { other, type Seat } from '@xesmona/games';
import type { GameSnapshot } from '@xesmona/games/api';
import {
  simulate,
  type State,
  type Position,
  type Tuning,
  HZ,
  TEAM,
  DEFAULTS,
  outcome,
  isSetup,
  isTimeout,
  celebrationMs,
  resetMs,
  type CapsView,
  type LastShot,
  type LastTimeout,
} from '@xesmona/games/caps';
import type { PresentationEvent } from '../games/useGame';

/** A player's view: during the formation setup it hides the opponent's choice (ADR 0023). */
export type Snapshot = GameSnapshot<CapsView>;
/** What a clip plays to reach `target`: a shot, or a timeout (ADR 0024). */
export type Clip = {
  target: Snapshot;
  shot: LastShot | LastTimeout;
  bot: boolean;
  /** The bot's first shot of a round it starts (`enter`). */
  opening?: true;
};
export type Playback = {
  shown: Snapshot;
  queue: Clip[];
  recovering: boolean;
  /**
   * The last snapshot the server sent, never a prediction: a late shot's timeout (ADR 0024)
   * starts from it, even after the predicted shot has scored or finished on screen.
   */
  base: Snapshot;
};
export type Action =
  PresentationEvent<CapsView> | { type: 'crossed' | 'complete'; shot: Clip['shot'] };

export function open(shown: Snapshot): Playback {
  return { shown, queue: [], recovering: false, base: shown };
}

/**
 * A pitch seen for the first time. If the bot started the round and nobody has shot since, its
 * shot is still to be seen: the kick-off, and the shot to play. Otherwise, the pitch as it is.
 */
export function enter(target: Snapshot): Playback {
  const { state } = target;
  const shot = state.last;
  if (
    target.status !== 'playing' ||
    state.shots !== 1 ||
    !shot ||
    isTimeout(shot) ||
    !isBot(target, shot.seat)
  )
    return open(target);
  const kickoff: CapsView = {
    ...state,
    ...shot.before,
    score: [0, 0],
    shots: 0,
    turn: shot.seat,
    isKickoff: true,
    last: null,
  };
  return {
    shown: { ...target, state: kickoff },
    queue: [{ target, shot, bot: true, opening: true }],
    recovering: false,
    base: target,
  };
}

const isBot = ({ mode, players }: Snapshot, seat: Seat) =>
  mode === 'vs_bot' && players.some((p) => p.seat === seat && p.kind === 'bot');

function samePosition(a: Position, b: Position) {
  return (
    a.caps.length === b.caps.length &&
    a.ball.x === b.ball.x &&
    a.ball.y === b.ball.y &&
    a.caps.every((p, i) => p.x === b.caps[i]?.x && p.y === b.caps[i]?.y)
  );
}

function sameShot(a: State['last'], b: State['last']) {
  return (
    a &&
    b &&
    !isTimeout(a) &&
    !isTimeout(b) &&
    a.seat === b.seat &&
    a.cap === b.cap &&
    a.dx === b.dx &&
    a.dy === b.dy &&
    samePosition(a.before, b.before)
  );
}

const timeoutsOf = (snapshot: Snapshot) =>
  (snapshot.state.timeouts?.[0] ?? 0) + (snapshot.state.timeouts?.[1] ?? 0);

/** `next` is a timeout taken from `base`'s position (ADR 0024). */
function timesOut(base: Snapshot, next: Snapshot, last: LastTimeout) {
  return (
    next.state.shots === base.state.shots &&
    timeoutsOf(next) === timeoutsOf(base) + 1 &&
    last.seat === base.state.turn &&
    samePosition(base.state, last.before)
  );
}

/** Follow shots rather than versions: confirmations and metadata changes aren't new shots. */
export function playback(current: Playback, event: Action): Playback {
  const next = follow(current, event);
  if (next === current) return current;
  // Only the server's snapshots are a base: a prediction or a clip's step keeps the last one.
  const base = 'shot' in event || event.type === 'prediction' ? current.base : event.snapshot;
  return next.base === base ? next : { ...next, base };
}

function follow(current: Playback, event: Action): Playback {
  const { shown, queue, base } = current;
  if ('shot' in event) {
    const active = queue[0];
    if (!active || active.shot !== event.shot) return current;
    return {
      shown: active.target,
      queue: event.type === 'crossed' ? queue : queue.slice(1),
      recovering: false,
      base,
    };
  }
  const next = event.snapshot;
  const tail = queue.at(-1)?.target ?? shown;
  if (next.round < tail.round || next.version < tail.version) return current;
  if (event.type === 'rejected') return { ...open(next), recovering: true };
  if (!current.recovering) {
    // A rematch while the match is open, or the end of a setup: the pitch is new.
    const placed = isSetup(tail.state) && !isSetup(next.state);
    if (next.round !== tail.round || placed) return enter(next);
    // Connecting asks for the same pitch again, which must not cut the bot's first shot.
    if (
      event.type === 'refresh' &&
      queue[0]?.opening &&
      next.version === tail.version &&
      next.status === 'playing'
    )
      return current;
  }
  // The initial Realtime subscription refreshes the lookup. Pitch ties a drag to
  // its board object, so replacing an unchanged board would cancel the first pull.
  if (
    event.type === 'refresh' &&
    !queue.length &&
    !current.recovering &&
    next.round === shown.round &&
    next.version === shown.version &&
    next.status === 'playing' &&
    next.state.shots === shown.state.shots &&
    next.state.turn === shown.state.turn &&
    next.state.score[0] === shown.state.score[0] &&
    next.state.score[1] === shown.state.score[1] &&
    samePosition(next.state, shown.state)
  )
    return open({ ...next, state: shown.state });
  if (event.type === 'refresh' || current.recovering || next.status === 'expired')
    return open(next);
  const a = tail.state,
    b = next.state;
  if (isTimeout(b.last)) {
    const last = b.last;
    // The same timeout again (an HTTP answer after its broadcast): keep its timeline.
    if (isTimeout(a.last) && next.version === tail.version && queue.length) {
      const updated = queue.slice();
      updated[updated.length - 1] = { ...queue.at(-1)!, target: next };
      return { shown, queue: updated, recovering: false, base };
    }
    const clip = { target: next, shot: last, bot: false };
    if (timesOut(tail, next, last)) return { ...current, queue: [...queue, clip] };
    // A shot that came too late was never saved: its prediction gives way to the timeout,
    // whether it is still rolling, has scored or has finished on screen.
    if (timesOut(base, next, last)) return { shown: base, queue: [clip], recovering: false, base };
    return open(next);
  }
  if (b.shots === a.shots) {
    if (!sameShot(a.last, b.last) || !queue.length) return open(next);
    // Keep the clip identity and timeline when a real response replaces a prediction.
    const updated = queue.slice();
    updated[updated.length - 1] = { ...queue.at(-1)!, target: next };
    return { shown: shown === tail ? next : shown, queue: updated, recovering: false, base };
  }
  const shot = b.last;
  if (!shot || b.shots !== a.shots + 1 || shot.seat !== a.turn || !samePosition(a, shot.before))
    return open(next);
  const bot = event.type === 'confirmed' && isBot(next, shot.seat);
  return { ...current, queue: [...queue, { target: next, shot, bot }] };
}

export const highlightMs = 500;
// Shared with the server, which starts the next clock when the replay ends (ADR 0024).
export { celebrationMs, resetMs };
export function animate(shot: Clip['shot'], tuning: Tuning = DEFAULTS, bot = false) {
  // A timeout moves nothing: the notice shows at once, then the walk back (ADR 0024).
  if (isTimeout(shot)) {
    return {
      frames: [shot.before],
      delay: 0,
      cap: -1,
      goal: other(shot.seat),
      duration: 0,
      end: shot.before,
      timeout: true,
    };
  }
  const frames: Position[] = [shot.before];
  const result = simulate(shot.before, shot, tuning, (frame) => frames.push(frame));
  const delay = bot ? highlightMs : 0;
  return {
    frames,
    delay,
    cap: shot.seat * TEAM + shot.cap,
    goal: result.goal,
    duration: delay + (result.steps * 1000) / HZ,
    end: result.end,
    timeout: false,
  };
}

export function frameIndex(run: ReturnType<typeof animate>, ms: number) {
  return Math.min(run.frames.length - 1, Math.floor((Math.max(0, ms - run.delay) * HZ) / 1000));
}
export function sample(run: ReturnType<typeof animate>, target: State, ms: number) {
  if (ms < run.delay)
    return { position: run.frames[0]!, highlight: run.cap, crossed: false, done: false };
  if (ms < run.duration) {
    return {
      position: run.frames[frameIndex(run, ms)]!,
      crossed: false,
      done: false,
    };
  }
  if (run.goal === null) return { position: target, crossed: false, done: true };
  const since = ms - run.duration;
  if (since < celebrationMs) return { position: run.end, crossed: true, done: false };
  if (outcome(target) || since >= celebrationMs + resetMs)
    return { position: target, crossed: true, done: true };
  const t = (since - celebrationMs) / resetMs;
  const ease = t * t * (3 - 2 * t);
  const lerp = (a: number, b: number) => a + (b - a) * ease;
  const point = (p: Position['ball'], q: Position['ball']) => ({
    x: lerp(p.x, q.x),
    y: lerp(p.y, q.y),
  });
  const position = {
    caps: run.end.caps.map((p, i) => point(p, target.caps[i]!)),
    ball: point(run.end.ball, target.ball),
  };
  return { position, crossed: true, done: false };
}
