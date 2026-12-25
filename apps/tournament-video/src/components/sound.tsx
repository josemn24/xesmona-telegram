import { Audio, Sequence, staticFile } from 'remotion';
import type { Media, SoundName } from '../media';
import { FPS } from '../timeline';

interface SoundProps {
  name: SoundName;
  media: Media;
  /** When it hits, in seconds of the take. */
  at: number;
  /** When it is cut, for the ones that go on. */
  until?: number;
  /** Low enough to stay under the voice. */
  volume: number;
}

export function Sound({ name, media, at, until, volume }: SoundProps) {
  const file = media.sounds[name];
  if (!file) return null;
  const from = Math.round(at * FPS);
  return (
    <Sequence
      name={name}
      from={from}
      durationInFrames={until === undefined ? Infinity : Math.round(until * FPS) - from}
      layout="none"
    >
      <Audio src={staticFile(`sounds/${file}`)} volume={volume} />
    </Sequence>
  );
}
