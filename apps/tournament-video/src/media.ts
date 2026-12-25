// The files the video uses. scripts/assets.ts puts them in public/ and measures them.

export const CLIPS = [
  'walls',
  'sink-the-fleet',
  'cap-football',
  'four-in-a-row',
  'wall-race',
  'dots-and-boxes',
  'standings',
  'bracket',
  'clocks',
  'ready-lobby',
] as const;

/** Recordings of a phone, in recordings/: 1080 pixels wide, 30 frames per second, no sound. */
export const RECORDINGS = ['activate-mode'] as const;

export type ClipName = (typeof CLIPS)[number] | (typeof RECORDINGS)[number];

/** From docs/tournament/video/references/, without extension. */
export const KEYFRAMES = [
  'keyframes/01-xes-scroll',
  'keyframes/07-xes-commitment',
  'keyframes/08-calendar',
  'keyframes/09-clock',
  'keyframes/11-empty-chair',
  'keyframes/12-xes-invitation',
  'masters/02-room',
] as const;

/** The sound effects: sounds/<name>.wav (or .mp3, .m4a), each starting right on its hit. */
export const SOUNDS = ['seal-break', 'stamp', 'ticking'] as const;
export type SoundName = (typeof SOUNDS)[number];

export type VoiceFiles = Record<string, { file: string; seconds: number }>;

/** public/media.json: how long each recording is. A type, not an interface: Remotion's props. */
export type Media = {
  clips: Partial<Record<ClipName, number>>;
  voice: VoiceFiles;
  /** The file of each effect; the ones not there are silent. */
  sounds: Partial<Record<SoundName, string>>;
  /** The background music, if there is any. */
  music?: string;
};
