// The style of docs/tournament/video/README.md.
import type { CSSProperties } from 'react';
import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';

export const COLORS = {
  night: '#101b39',
  cream: '#f5e5ca',
  ribbon: '#520d0e',
  wax: '#882d2c',
  gold: '#d37623',
  parchment: '#e3ad8b',
  wood: '#7a422e',
  ink: '#2b1a14',
} as const;

const FAMILY = 'Roboto Serif Variable';

/** Titles: heavy, condensed capitals. */
export const DISPLAY: CSSProperties = {
  fontFamily: `'${FAMILY}', serif`,
  fontWeight: 800,
  fontStretch: '50%',
  lineHeight: 1.02,
  textTransform: 'uppercase',
};

/** Everything else: a sturdy serif in sentence case. */
export const TEXT: CSSProperties = {
  fontFamily: `'${FAMILY}', serif`,
  fontWeight: 650,
  fontStretch: '82%',
  lineHeight: 1.15,
};

// No frame is drawn until the fonts are there. They are loaded from public/ and not with the
// package's CSS, because Remotion's studio doesn't serve files from node_modules.
const loading = delayRender('Loading the fonts');
const RANGES = { weight: '100 900', stretch: '50% 150%' };
Promise.all(
  (['normal', 'italic'] as const).map((style) =>
    new FontFace(FAMILY, `url(${staticFile(`fonts/roboto-serif-${style}.woff2`)})`, {
      ...RANGES,
      style,
    }).load(),
  ),
)
  .then((fonts) => {
    for (const font of fonts) document.fonts.add(font);
    continueRender(loading);
  })
  .catch((error: unknown) => cancelRender(error));
