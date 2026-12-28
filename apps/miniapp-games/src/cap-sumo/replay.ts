// The replay of a Cap Sumo shot: the caps slide, the ones that go over the edge drop, and then the
// platform shrinks if it is due and takes the caps left outside with it. It ends at the saved state.
import {
  DEFAULTS,
  HZ,
  isOn,
  radiusAt,
  simulate,
  type Caps,
  type LastShot,
  type Point,
  type Tuning,
} from '@xesmona/games/cap-sumo';

/** How long a cap takes to drop out of sight. */
export const fallMs = 420;
export const shrinkMs = 700;
/** How far a dropping cap goes on, in steps at the speed it left with. */
const DRIFT = 24;

interface Fall {
  index: number;
  /** When it starts, from the start of the replay. */
  at: number;
  from: Point;
  drift: Point;
}
export interface Falling extends Point {
  index: number;
  /** From 0, on the edge, to 1, gone. */
  progress: number;
}
export interface Shown {
  caps: Caps;
  radius: number;
  falling: Falling[];
  done: boolean;
}

/** `shots` is how many had been played before this one. */
export function replay(last: LastShot, shots: number, tuning: Tuning = DEFAULTS) {
  const from = radiusAt(shots, tuning),
    to = radiusAt(shots + 1, tuning);
  const frames: Caps[] = [last.before];
  const run = simulate(last.before, last, from, tuning, (frame) => frames.push(frame));
  const falls: Fall[] = run.falls.map(({ index, step }) => {
    // The last place it was seen, and how it was moving.
    const p = frames[step - 1]![index]!;
    const q = frames[step - 2]?.[index] ?? p;
    return {
      index,
      at: (step * 1000) / HZ,
      from: p,
      drift: { x: (p.x - q.x) * DRIFT, y: (p.y - q.y) * DRIFT },
    };
  });
  const slidMs = Math.max((run.steps * 1000) / HZ, ...falls.map((f) => f.at + fallMs));
  const shrunkMs = slidMs + (to < from ? shrinkMs : 0);
  run.end.forEach((p, index) => {
    if (p && !isOn(p, to)) falls.push({ index, at: shrunkMs, from: p, drift: { x: 0, y: 0 } });
  });
  const lost = falls.some((f) => f.at === shrunkMs);
  return { frames, falls, from, to, slidMs, shrunkMs, duration: shrunkMs + (lost ? fallMs : 0) };
}

export function sample(run: ReturnType<typeof replay>, ms: number): Shown {
  const frame = run.frames[Math.min(run.frames.length - 1, Math.floor((ms * HZ) / 1000))]!;
  const started = run.falls.filter((f) => ms >= f.at);
  const t = Math.min(1, Math.max(0, (ms - run.slidMs) / shrinkMs));
  return {
    caps: frame.map((p, i) => (started.some((f) => f.index === i) ? null : p)),
    radius: run.from + (run.to - run.from) * t * t * (3 - 2 * t),
    falling: started
      .filter((f) => ms < f.at + fallMs)
      .map(({ index, at, from, drift }) => {
        const progress = (ms - at) / fallMs;
        return {
          index,
          x: from.x + drift.x * progress,
          y: from.y + drift.y * progress,
          progress,
        };
      }),
    done: ms >= run.duration,
  };
}
