// The replay of a Cap Golf shot: caps slide and balls roll, and what reaches the hole or the water
// drops out of sight. It ends at the saved board, with whatever was in the water back in its place.
import {
  DEFAULTS,
  HZ,
  simulate,
  type Drop,
  type Frame,
  type Hole,
  type PlayedShot,
  type Point,
  type Tuning,
} from '@xesmona/games/cap-golf';
import { rolled, type Skins } from './ball';

/** How long a piece takes to drop out of sight. */
export const dropMs = 420;
/** How long the bot's cap is highlighted before it shoots, as in the other caps games. */
export const highlightMs = 500;

export interface Dropping extends Point {
  piece: number;
  into: Drop['into'];
  /** From 0, on the board, to 1, gone. */
  progress: number;
}

/** A bot's shot waits for the highlight. */
export function replay(
  hole: Hole,
  shot: PlayedShot,
  skins: Skins,
  tuning: Tuning = DEFAULTS,
  bot = false,
) {
  const delay = bot ? highlightMs : 0;
  const frames: Frame[] = [shot.before];
  const run = simulate(hole, shot.before, shot, tuning, (frame) => frames.push(frame));
  const drops = run.drops.map(({ piece, into, step }) => {
    const from = frames[step - 1]![piece]!;
    return {
      piece,
      into,
      at: delay + (step * 1000) / HZ,
      from,
      to: into === 'hole' ? hole.cup : from,
    };
  });
  const duration = Math.max(delay + (run.steps * 1000) / HZ, ...drops.map((d) => d.at + dropMs));
  return { frames, skins: rolled(frames, skins), drops, delay, seat: shot.seat, duration };
}

export function sample(run: ReturnType<typeof replay>, ms: number) {
  const { frames, skins, drops, delay, duration } = run;
  const index = Math.min(frames.length - 1, Math.floor((Math.max(0, ms - delay) * HZ) / 1000));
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
    /** The seat whose cap is about to be shot by the bot. */
    highlight: ms < delay ? run.seat : undefined,
    done: ms >= duration,
  };
}
