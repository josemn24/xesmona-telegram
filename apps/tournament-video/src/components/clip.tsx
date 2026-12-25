import type { ReactNode } from 'react';
import { Freeze, OffthreadVideo, staticFile, useCurrentFrame } from 'remotion';
import type { ClipName } from '../media';
import { COLORS } from '../theme';
import { cameraAt, cameraTransform, type Look } from './camera';
import { FPS, type Crop } from '../timeline';

interface ClipProps {
  clip: ClipName;
  crop: Crop;
  /** The size on screen. Whatever of the crop doesn't fit is cut off evenly. */
  width: number;
  height: number;
  /** The second of the clip to start from. */
  from?: number | undefined;
  /** The clip stops at this second and holds the picture. */
  until: number;
  /** Holds the first picture for this long before it plays, in seconds. */
  hold?: number | undefined;
  /** Shows only the picture at `until`. */
  still?: boolean;
  /** Moves over the crop, in seconds of the take. */
  camera?: readonly Look[] | undefined;
  /** Drawn on the recording: it moves with the camera. */
  children?: ReactNode;
}

/** Part of a recording, in a gold frame. */
export function Clip({
  clip,
  crop,
  width,
  height,
  from = 0,
  until,
  hold = 0,
  still,
  camera,
  children,
}: ClipProps) {
  const frame = useCurrentFrame();
  const first = Math.round(from * FPS);
  // One frame short of the end: there is nothing to draw at the end itself.
  const last = Math.max(0, Math.floor(until * FPS) - first - 1);
  const wait = Math.round(hold * FPS);
  const shown = still ? last : Math.min(last, Math.max(0, frame - wait));
  const scale = Math.max(width / crop.width, height / crop.height);
  return (
    <div
      style={{
        position: 'relative',
        overflow: 'hidden',
        width,
        height,
        borderRadius: 20,
        outline: `6px solid ${COLORS.gold}`,
        boxShadow: '0 24px 70px rgb(0 0 0 / 0.6)',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transformOrigin: '0 0',
          transform: camera && cameraTransform(cameraAt(frame / FPS, camera)),
        }}
      >
        <Freeze frame={shown} active={shown !== frame}>
          <OffthreadVideo
            muted
            src={staticFile(`clips/${clip}.mp4`)}
            trimBefore={first}
            style={{
              position: 'absolute',
              width: 1080 * scale,
              maxWidth: 'none',
              left: (width - crop.width * scale) / 2 - crop.x * scale,
              top: (height - crop.height * scale) / 2 - crop.y * scale,
            }}
          />
        </Freeze>
        {children}
      </div>
    </div>
  );
}

/** The biggest size with the crop's shape that fits. */
export function fit({ width, height }: Crop, maxWidth: number, maxHeight: number) {
  const scale = Math.min(maxWidth / width, maxHeight / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
