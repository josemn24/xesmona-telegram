// The replay of a Cap Golf shot: the caps slide, and the ones that reach the hole or the water drop
// out of sight. It ends at the saved board, with a cap from the water back in its place.
import {
  DEFAULTS,
  HOLES,
  HZ,
  simulate,
  teeFor,
  type Caps,
  type Drop,
  type PlayedShot,
  type Point,
  type Tuning,
} from '@xesmona/games/cap-golf';

/** How long a cap takes to drop out of sight. */
export const dropMs = 420;

export interface Dropping extends Point {
  seat: Drop['seat'];
  into: Drop['into'];
  /** From 0, on the board, to 1, gone. */
  progress: number;
}
export interface Shown {
  caps: Caps;
  dropping: Dropping[];
  done: boolean;
}

export function replay(shot: PlayedShot, tuning: Tuning = DEFAULTS) {
  const hole = HOLES[shot.hole]!;
  const [a, b] = shot.before;
  // A first shot leaves from the tee.
  const start: Caps = shot.seat === 0 ? [a ?? teeFor(hole, b), b] : [a, b ?? teeFor(hole, a)];
  const frames: Caps[] = [start];
  const run = simulate(hole, shot.before, shot, tuning, (frame) => frames.push(frame));
  const drops = run.drops.map(({ seat, into, step }) => ({
    seat,
    into,
    at: (step * 1000) / HZ,
    from: frames[step - 1]![seat]!,
    // The hole pulls it to its centre; in the water it sinks where it is.
    to: into === 'hole' ? hole.cup : frames[step - 1]![seat]!,
  }));
  const duration = Math.max((run.steps * 1000) / HZ, ...drops.map((d) => d.at + dropMs));
  return { frames, drops, duration };
}

export function sample({ frames, drops, duration }: ReturnType<typeof replay>, ms: number): Shown {
  const step = Math.floor((Math.max(0, ms) * HZ) / 1000);
  const caps = frames[Math.min(frames.length - 1, step)]!;
  const active = drops.filter((d) => ms >= d.at && ms < d.at + dropMs);
  const gone = (seat: Drop['seat']) => active.some((d) => d.seat === seat);
  return {
    caps: active.length ? [gone(0) ? null : caps[0], gone(1) ? null : caps[1]] : caps,
    dropping: active.map(({ seat, into, at, from, to }) => {
      const progress = (ms - at) / dropMs;
      // It is over the hole before it is out of sight.
      const t = Math.min(1, progress * 2);
      return {
        seat,
        into,
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
        progress,
      };
    }),
    done: ms >= duration,
  };
}
