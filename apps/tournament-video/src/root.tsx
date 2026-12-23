import { Composition, staticFile, type CalculateMetadataFunction } from 'remotion';
import { Invitation, type InvitationProps } from './invitation';
import type { Media } from './media';
import { FPS, planVideo } from './timeline';

// The voice sets the length, so it is read before anything is drawn.
const withMedia: CalculateMetadataFunction<InvitationProps> = async ({ props }) => {
  const media = (await fetch(staticFile('media.json')).then((file) => file.json())) as Media;
  return { durationInFrames: planVideo(media.voice).frames, props: { ...props, media } };
};

const NO_MEDIA: Media = { clips: {}, voice: {}, sounds: {} };

export function Root() {
  const shared = {
    component: Invitation,
    width: 1080,
    height: 1920,
    fps: FPS,
    durationInFrames: 73 * FPS,
    calculateMetadata: withMedia,
  };
  return (
    <>
      <Composition id="invitation" {...shared} defaultProps={{ guide: false, media: NO_MEDIA }} />
      <Composition id="draft" {...shared} defaultProps={{ guide: true, media: NO_MEDIA }} />
    </>
  );
}
