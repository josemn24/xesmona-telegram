import { Composition, staticFile, type CalculateMetadataFunction } from 'remotion';
import { Competitive } from './competitive';
import { COMPETITIVE_TAKES } from './competitive-script';
import { Invitation } from './invitation';
import type { Media } from './media';
import { FPS, planVideo, TAKES, type Take } from './timeline';
import type { VideoProps } from './video';

// The voice sets the length, so it is read before anything is drawn.
const withMedia =
  (script: readonly Take[]): CalculateMetadataFunction<VideoProps> =>
  async ({ props }) => {
    const media = (await fetch(staticFile('media.json')).then((file) => file.json())) as Media;
    return { durationInFrames: planVideo(media.voice, script).frames, props: { ...props, media } };
  };

const NO_MEDIA: Media = { clips: {}, voice: {}, sounds: {} };
const SCREEN = { width: 1080, height: 1920, fps: FPS };

const FINAL = { guide: false, media: NO_MEDIA };
const DRAFT = { guide: true, media: NO_MEDIA };

export function Root() {
  const invitation = {
    ...SCREEN,
    component: Invitation,
    durationInFrames: planVideo({}).frames,
    calculateMetadata: withMedia(TAKES),
  };
  const competitive = {
    ...SCREEN,
    component: Competitive,
    durationInFrames: planVideo({}, COMPETITIVE_TAKES).frames,
    calculateMetadata: withMedia(COMPETITIVE_TAKES),
  };
  return (
    <>
      <Composition id="invitation" {...invitation} defaultProps={FINAL} />
      <Composition id="draft" {...invitation} defaultProps={DRAFT} />
      <Composition id="competitive" {...competitive} defaultProps={FINAL} />
      <Composition id="competitive-draft" {...competitive} defaultProps={DRAFT} />
    </>
  );
}
