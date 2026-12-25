// Gathers in public/ everything the video uses, because Remotion only serves files from there:
// the artwork, the props cut out of their sheet, the clips, the voice and the sound effects. It also measures the
// clips and the voice (public/media.json), and says what is missing.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { CLIPS, KEYFRAMES, RECORDINGS, SOUNDS } from '../src/media';
import type { Media } from '../src/media';
import { MUSIC_START } from '../src/music';
import { COMPETITIVE_TAKES } from '../src/competitive-script';
import { FPS, planVideo, TAKES } from '../src/timeline';
import { cutOut, type Prop } from './cut-out';

const APP = resolve(import.meta.dirname, '..');
const PUBLIC = join(APP, 'public');
const VOICE = join(APP, 'voice');
const EFFECTS = join(APP, 'sounds');
const PHONE = join(APP, 'recordings');
const RECORDED = join(APP, '../video-capture/out');
const FONT = join(APP, 'node_modules/@fontsource-variable/roboto-serif');
const ARTWORK = join(APP, '../../docs/tournament/video/references');

const PROPS: Record<string, Prop> = {
  trophy: {
    crop: { x: 110, y: 10, width: 760, height: 660 },
    holes: [
      [100, 200],
      [585, 210],
    ],
  },
  'envelope-sealed': { crop: { x: 75, y: 725, width: 380, height: 230 } },
  'envelope-open': { crop: { x: 480, y: 660, width: 380, height: 290 } },
  seal: { crop: { x: 48, y: 1153, width: 200, height: 195 } },
  'seal-broken': { crop: { x: 266, y: 1153, width: 215, height: 195 } },
};

function secondsOf(file: string): number {
  const args = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file];
  return Number(execFileSync('ffprobe', args, { encoding: 'utf8' }));
}

const missingClips = CLIPS.filter((clip) => !existsSync(join(RECORDED, `${clip}.mp4`)));
if (missingClips.length > 0) {
  console.error(`Clips not recorded yet: ${missingClips.join(', ')}. Record them with:`);
  console.error(`  pnpm --filter @xesmona/video-capture record ${missingClips.join(' ')}`);
  process.exit(1);
}

rmSync(PUBLIC, { recursive: true, force: true });
for (const folder of ['fonts', 'keyframes', 'props', 'clips', 'voice', 'sounds']) {
  mkdirSync(join(PUBLIC, folder), { recursive: true });
}

for (const style of ['normal', 'italic']) {
  copyFileSync(
    join(FONT, `files/roboto-serif-latin-full-${style}.woff2`),
    join(PUBLIC, 'fonts', `roboto-serif-${style}.woff2`),
  );
}
for (const keyframe of KEYFRAMES) {
  copyFileSync(
    join(ARTWORK, `${keyframe}.png`),
    join(PUBLIC, 'keyframes', `${basename(keyframe)}.png`),
  );
}
for (const [name, prop] of Object.entries(PROPS)) {
  cutOut(join(ARTWORK, 'masters/03-props.png'), prop, join(PUBLIC, 'props', `${name}.png`));
}

const media: Media = { clips: {}, voice: {}, sounds: {} };
for (const clip of CLIPS) {
  const file = join(RECORDED, `${clip}.mp4`);
  copyFileSync(file, join(PUBLIC, 'clips', `${clip}.mp4`));
  media.clips[clip] = secondsOf(file);
}

for (const recording of RECORDINGS) {
  const file = join(PHONE, `${recording}.mp4`);
  if (!existsSync(file)) {
    console.warn(`Recording missing: recordings/${recording}.mp4. The competitive video needs it.`);
    continue;
  }
  copyFileSync(file, join(PUBLIC, 'clips', `${recording}.mp4`));
  media.clips[recording] = secondsOf(file);
}

const SCRIPTS = { invitation: TAKES, competitive: COMPETITIVE_TAKES };
const lines: string[] = [...TAKES, ...COMPETITIVE_TAKES].flatMap(({ voice }) =>
  voice.map(({ name }) => name),
);
for (const file of readdirSync(VOICE).filter((name) => /\.(mp3|wav|m4a)$/i.test(name))) {
  const name = basename(file, extname(file));
  if (!lines.includes(name)) {
    console.warn(`voice/${file} isn't a line of the script: ignored.`);
    continue;
  }
  copyFileSync(join(VOICE, file), join(PUBLIC, 'voice', file));
  media.voice[name] = { file, seconds: secondsOf(join(VOICE, file)) };
}
for (const name of SOUNDS) {
  const file = readdirSync(EFFECTS).find((found) =>
    ['.wav', '.mp3', '.m4a'].some((extension) => found === name + extension),
  );
  if (!file) {
    console.warn(`Sound effect missing, so silent: sounds/${name}.wav`);
    continue;
  }
  copyFileSync(join(EFFECTS, file), join(PUBLIC, 'sounds', file));
  media.sounds[name] = file;
}

const plans = Object.entries(SCRIPTS).map(([name, script]) => ({
  name,
  ...planVideo(media.voice, script),
}));
const longest = Math.max(...plans.map(({ frames }) => frames));
const music = readdirSync(EFFECTS).find((name) => /^music\.(mp3|wav|m4a)$/i.test(name));
if (music) {
  // Only the part the longest video uses, as loud as the voice: src/music.ts turns it down from there.
  media.music = 'music.wav';
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-ss', String(MUSIC_START), '-t', String(longest / FPS)],
    ...['-i', join(EFFECTS, music), '-vn', '-af', 'loudnorm=I=-16:TP=-2', '-ar', '48000'],
    join(PUBLIC, 'sounds', media.music),
  ]);
}
writeFileSync(join(PUBLIC, 'media.json'), JSON.stringify(media, null, 2));

for (const { name: video, takes, frames } of plans) {
  console.log(`\n${video}: ${(frames / FPS).toFixed(1)} s.`);
  for (const { take, seconds, lines: spoken } of takes) {
    const longer = seconds - take.seconds;
    if (longer > 0.05) {
      console.log(
        `Take ${take.id} runs ${longer.toFixed(1)} s over the storyboard, for its voice.`,
      );
    }
    for (const { name, late } of spoken) {
      if (late > 0.05)
        console.log(`${name} starts ${late.toFixed(1)} s late: the one before is long.`);
    }
  }
  const spoken = takes.flatMap((take) => take.lines);
  const missing = spoken.filter(({ file }) => !file).map(({ name }) => name);
  console.log(`Voice: ${spoken.length - missing.length} of ${spoken.length} lines.`);
  if (missing.length > 0) console.log(`  Missing, timed by estimate: ${missing.join(', ')}`);
}
console.log(`\nMusic: ${music ?? 'none'}.`);
