// The script and its timing (docs/tournament/video/script.md), with no React, so the assets script
// and the tests can use it too. Times are in seconds from the start of the take.
import type { ClipName, VoiceFiles } from './media';

export const FPS = 30;

/** One audio file of the voice: voice/<name>.mp3 (or .wav, .m4a). */
export interface Line {
  name: string;
  text: string;
  /** When it starts. By default, at the start of the take or after the line before. */
  at?: number;
  /** Silence before it. */
  pause?: number;
}

export interface Take {
  id: string;
  /** The storyboard's length. The take gets longer if its voice needs it, never shorter. */
  seconds: number;
  voice: readonly Line[];
  /** What the background music does, besides going down under the voice. */
  music?: 'silent' | 'loud';
}

/** Silence at the start and at the end of a take, around the voice. */
const LEAD = 0.3;
const TAIL = 0.4;

export const TAKES = [
  {
    id: '1',
    seconds: 4,
    voice: [{ name: 'take-01', text: 'Esta Navidad, la sobremesa se juega.' }],
  },
  {
    id: '2',
    seconds: 5,
    voice: [{ name: 'take-02', text: 'Llega el torneo Xes Games Christmas Edition.' }],
  },
  {
    id: '3',
    seconds: 10,
    // Each name lands on its game: see GAME_SHOTS.
    voice: [
      { name: 'take-03-1', text: 'Muros,', at: 0.8 },
      { name: 'take-03-2', text: 'barcos,', at: 2 },
      { name: 'take-03-3', text: 'chapas,', at: 3.2 },
      { name: 'take-03-4', text: 'cuatro en raya…', at: 4.8 },
      { name: 'take-03-5', text: 'Seis juegos, y todos en Telegram.', at: 6 },
    ],
  },
  {
    id: '4',
    seconds: 6,
    voice: [
      {
        name: 'take-04',
        text: 'Primero, la liga: seis jornadas, y en cada una, un rival nuevo.',
      },
    ],
  },
  {
    id: '5',
    seconds: 6,
    voice: [
      {
        name: 'take-05',
        text: 'Los ocho mejores pasan a las eliminatorias. Ahí, quien pierde, a casa.',
      },
    ],
  },
  {
    id: '6',
    seconds: 4,
    voice: [{ name: 'take-06', text: 'Se juega con reloj: si te duermes, lo pagas.' }],
  },
  {
    id: '7',
    seconds: 4,
    // "Compromiso" is said in silence.
    music: 'silent',
    voice: [
      { name: 'take-07-1', text: 'Solo te pedimos una cosa:' },
      { name: 'take-07-2', text: 'compromiso.', pause: 0.7 },
    ],
  },
  {
    id: '8',
    seconds: 4,
    voice: [{ name: 'take-08', text: 'Una partida al día. Unos minutos.' }],
  },
  {
    id: '9',
    seconds: 7,
    voice: [
      {
        name: 'take-09',
        text: 'Cada jornada tiene su hora de inicio. A partir de ahí, acuerda con tu rival cuándo jugáis.',
      },
    ],
  },
  {
    id: '10',
    seconds: 5,
    voice: [
      {
        name: 'take-10',
        text: '¿Un día imposible? Podéis recuperarla antes de que cierre la liga.',
      },
    ],
  },
  {
    id: '11',
    seconds: 5,
    voice: [
      {
        name: 'take-11',
        text: 'Pero no lo dejes pasar: al otro lado hay un amigo esperando.',
      },
    ],
  },
  {
    id: '12',
    seconds: 8,
    voice: [
      {
        name: 'take-12-1',
        text: 'Si puedes dedicarle unos minutos al día, queda un sobre por abrir: el tuyo.',
      },
      { name: 'take-12-2', text: '¿Te apuntas?', pause: 0.6 },
    ],
  },
  { id: 'end', seconds: 5, voice: [], music: 'loud' },
] as const satisfies readonly Take[];

export type TakeId = (typeof TAKES)[number]['id'];

/** The part of a clip that shows its board, in pixels of the 1080×1920 recording. */
export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GameShot {
  clip: ClipName;
  /** As the bot shows it, so players recognise it in the group. */
  name: string;
  /** From this second of the clip… */
  from: number;
  /** …and for this long. */
  seconds: number;
  crop: Crop;
}

/** Take 3: the seals break, then the six games, then the grid with all of them. */
export const SEALS_SECONDS = 0.8;
export const GAME_SHOTS: readonly GameShot[] = [
  {
    clip: 'walls',
    name: 'Walls',
    from: 0.9,
    seconds: 1.2,
    crop: { x: 40, y: 220, width: 1000, height: 1000 },
  },
  {
    clip: 'sink-the-fleet',
    name: 'Sink the Fleet',
    from: 1.9,
    seconds: 1.2,
    crop: { x: 0, y: 283, width: 1080, height: 985 },
  },
  {
    clip: 'cap-football',
    name: 'Cap Football',
    from: 1.4,
    seconds: 1.6,
    crop: { x: 60, y: 155, width: 960, height: 1610 },
  },
  {
    clip: 'four-in-a-row',
    name: 'Four in a row',
    from: 1.8,
    seconds: 1.2,
    crop: { x: 40, y: 165, width: 1000, height: 860 },
  },
  {
    clip: 'wall-race',
    name: 'Wall Race',
    from: 2.2,
    seconds: 1,
    crop: { x: 115, y: 220, width: 850, height: 1020 },
  },
  {
    clip: 'dots-and-boxes',
    name: 'Dots and boxes',
    from: 1.9,
    seconds: 1,
    crop: { x: 90, y: 205, width: 900, height: 1190 },
  },
];

export interface PlannedLine {
  name: string;
  text: string;
  start: number;
  seconds: number;
  /** The audio file, or undefined while it isn't generated: then `seconds` is an estimate. */
  file: string | undefined;
  /** How much later than its `at` it starts, because the line before is still speaking. */
  late: number;
}

export interface PlannedTake {
  take: Take;
  /** In frames of the whole video. */
  from: number;
  frames: number;
  seconds: number;
  lines: PlannedLine[];
}

/** How long a line takes to say, more or less, while there is no audio. */
export function estimateSeconds(text: string): number {
  return 0.2 + text.split(/\s+/).length / 2.7;
}

/** Of the invitation, unless given the takes of another video. */
export function planVideo(
  voice: VoiceFiles,
  script: readonly Take[] = TAKES,
): { takes: PlannedTake[]; frames: number } {
  let from = 0;
  const takes = script.map((take): PlannedTake => {
    let free = 0;
    // Only real audio makes a take longer or a cue late: an estimate isn't worth moving things for.
    let spokenUntil = 0;
    const lines = take.voice.map(({ name, text, at, pause = 0 }) => {
      const wanted = at ?? (free === 0 ? LEAD : free + pause);
      const start = Math.max(wanted, spokenUntil);
      const audio = voice[name];
      const seconds = audio?.seconds ?? estimateSeconds(text);
      free = start + seconds;
      if (audio) spokenUntil = free;
      return { name, text, start, seconds, file: audio?.file, late: start - wanted };
    });
    const needed = spokenUntil > 0 ? spokenUntil + TAIL : 0;
    const frames = Math.ceil(Math.max(take.seconds, needed) * FPS);
    const planned = { take, from, frames, seconds: frames / FPS, lines };
    from += frames;
    return planned;
  });
  return { takes, frames: from };
}
