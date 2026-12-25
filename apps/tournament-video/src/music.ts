// How loud the background music is at each moment, with no React, so the tests can use it too.
import { FPS, type PlannedTake, type Take } from './timeline';

/** Where in the song the videos start, in seconds: scripts/assets.ts cuts it there. */
export const MUSIC_START = 0;

// Volumes over a song evened out to the loudness of the voice.
const UNDER_VOICE = 0.16;
const BETWEEN_LINES = 0.3;
const CALL_TO_ACTION = 0.6;

/** How long it takes to go down before a line and up after it, in seconds. */
const RAMP = 0.5;
const FADE_IN = 1;
const FADE_OUT = 2;
/** How long it takes to come back after the silence. */
const RETURN = 2;

const between = (value: number) => Math.min(1, Math.max(0, value));

export function musicVolume(takes: readonly PlannedTake[], frame: number): number {
  const seconds = frame / FPS;
  const find = (music: Take['music']) => takes.find(({ take }) => take.music === music);
  const silent = find('silent');
  const silence = silent ? silent.from / FPS : Infinity;
  const back = silent ? (silent.from + silent.frames) / FPS : Infinity;
  const ending = (find('loud')?.from ?? Infinity) / FPS;
  const last = takes.at(-1)!;
  const end = (last.from + last.frames) / FPS;

  // It stops dead there, with the ticking.
  if (seconds >= silence && seconds < back) return 0;

  // How far the nearest line is: 0 while it is said, 1 when the music is free.
  let free = 1;
  for (const { from, lines } of takes) {
    for (const { start, seconds: length } of lines) {
      const said = from / FPS + start;
      free = Math.min(free, between(Math.max(said - seconds, seconds - said - length) / RAMP));
    }
  }
  let volume = UNDER_VOICE + (BETWEEN_LINES - UNDER_VOICE) * free;
  volume += (CALL_TO_ACTION - volume) * between(seconds - ending) * free;
  volume *= between(seconds / FADE_IN) * between((end - seconds) / FADE_OUT);
  return seconds >= back ? volume * between((seconds - back) / RETURN) : volume;
}
