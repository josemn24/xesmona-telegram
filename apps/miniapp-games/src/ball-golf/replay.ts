// The replay of a shot in golf with a ball: everything slides, and what reaches the hole or the
// water drops out of sight. It ends at the board the engine leaves.
import {
  HOLE,
  simulate,
  type Drop,
  type Frame,
  type PlayedShot,
  type Tuning,
} from '@xesmona/games/ball-golf';
import { HZ, type Point } from '@xesmona/games/cap-golf';
import { dropMs } from '../cap-golf/replay';
import { rolled, type Skins } from './ball';

export interface Dropping extends Point {
  piece: number;
  into: Drop['into'];
  /** From 0, on the board, to 1, gone. */
  progress: number;
}

export function replay(shot: PlayedShot, tuning: Tuning, skins: Skins) {
  const frames: Frame[] = [shot.before];
  const run = simulate(HOLE, shot.before, shot, tuning, (frame) => frames.push(frame));
  const drops = run.drops.map(({ piece, into, step }) => {
    const from = frames[step - 1]![piece]!;
    return { piece, into, at: (step * 1000) / HZ, from, to: into === 'hole' ? HOLE.cup : from };
  });
  const duration = Math.max((run.steps * 1000) / HZ, ...drops.map((d) => d.at + dropMs));
  return { frames, skins: rolled(frames, skins), drops, duration };
}

export function sample({ frames, skins, drops, duration }: ReturnType<typeof replay>, ms: number) {
  const index = Math.min(frames.length - 1, Math.floor((ms * HZ) / 1000));
  const frame = frames[index]!;
  const active = drops.filter((d) => ms >= d.at && ms < d.at + dropMs);
  return {
    pieces: active.length
      ? frame.map((p, i) => (active.some((d) => d.piece === i) ? null : p))
      : frame,
    dropping: active.map(({ piece, into, at, from, to }): Dropping => {
      const progress = (ms - at) / dropMs;
      const t = Math.min(1, progress * 2);
      return {
        piece,
        into,
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
        progress,
      };
    }),
    skins: skins[index]!,
    done: ms >= duration,
  };
}
