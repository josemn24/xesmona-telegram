// The twelve chess pieces, drawn for this project (no third-party art), each in a 100×100 square.
// Shapes and not Unicode symbols: those depend on the phone's font, and some show as emoji.
// A square is about 40 px on a phone, so each piece is told by its outline: wide shapes, few lines
// inside, and pawns clearly shorter than the rest.
import type { ReactNode } from 'react';
import type { Color, PieceType } from './squares';

interface Ink {
  fill: string;
  outline: string;
  /** The knight's eye and the bishop's cut: they must show over the fill. */
  detail: string;
  /** The soft shadow down the right side. */
  shade: string;
}
const INK: Record<Color, Ink> = {
  w: { fill: '#fdfcf8', outline: '#2a2f36', detail: '#2a2f36', shade: 'rgb(38 52 68 / 0.17)' },
  b: { fill: '#3b4149', outline: '#0e1013', detail: '#dfe4ea', shade: 'rgb(0 0 0 / 0.3)' },
};

const Base = ({ shade }: Ink) => (
  <>
    <path d="M22 90V84Q22 77 30 77H70Q78 77 78 84V90Z" />
    <path d="M64 79H70Q76 79 76 84V88H64Z" fill={shade} stroke="none" />
  </>
);
const Shade = ({ d, shade }: { d: string; shade: string }) => (
  <path d={d} fill={shade} stroke="none" />
);

const SHAPES: Record<PieceType, (ink: Ink) => ReactNode> = {
  p: ({ shade }) => (
    <>
      <path d="M43 50H57C58 62 63 68 68 73C74 78 77 83 77 90H23C23 83 26 78 32 73C37 68 42 62 43 50Z" />
      <Shade
        shade={shade}
        d="M52 56H55.5C57 66 62 71 67 75C72 79 75 84 75 88H63C63 76 54 69 52 56Z"
      />
      <circle cx="50" cy="37" r="13.5" />
      <Shade shade={shade} d="M54 26A11.7 11.7 0 0 1 54 48C60 41 60 33 54 26Z" />
      <rect x="35" y="47" width="30" height="8" rx="4" />
    </>
  ),
  r: (ink) => (
    <>
      <path d="M33 42H67L71 78H29Z" />
      <Shade shade={ink.shade} d="M56 46H65.5L69 77H60Z" />
      <path d="M24 18H37V27H43.5V18H56.5V27H63V18H76V37L69 46H31L24 37Z" />
      <Shade shade={ink.shade} d="M65 20H74V36.5L68 44H60Q65 38 65 30Z" />
      <Base {...ink} />
    </>
  ),
  n: (ink) => (
    <>
      <path d="M31 78C30 64 43 59 47 48C42 52 37 53 33 58C28 63 19 59 18 52C17 46 23 42 26 36C29 28 33 24 40 21L42 9L53 18C71 21 79 37 78 57C77 67 74 73 73 78Z" />
      <Shade
        shade={ink.shade}
        d="M57 21C70 25 77 38 76 57C75 66 72 72 71.5 77H58C67 62 70 38 57 21Z"
      />
      <circle cx="39" cy="34" r="3.6" fill={ink.detail} stroke="none" />
      <Base {...ink} />
    </>
  ),
  b: (ink) => (
    <>
      <path d="M50 20C67 32 76 46 72 60C70 69 65 74 61 78H39C35 74 30 69 28 60C24 46 33 32 50 20Z" />
      <Shade
        shade={ink.shade}
        d="M62 33C72 44 73 53 70 60C68 68 64 73 60 77H50C64 66 68 50 62 33Z"
      />
      <circle cx="50" cy="15" r="7" />
      <path
        d="M60 31L49 49"
        fill="none"
        stroke={ink.detail}
        strokeWidth={5}
        strokeLinecap="round"
      />
      <Base {...ink} />
    </>
  ),
  q: (ink) => (
    <>
      <path d="M14 34L32 52L38 18L50 45L62 18L68 52L86 34L72 78H28Z" />
      <Shade shade={ink.shade} d="M82 40.5L70.5 77H57C63 70 67 62 69 53Z" />
      <circle cx="14" cy="32" r="6.5" />
      <circle cx="38" cy="16" r="6.5" />
      <circle cx="62" cy="16" r="6.5" />
      <circle cx="86" cy="32" r="6.5" />
      <Base {...ink} />
    </>
  ),
  k: (ink) => (
    <>
      <path d="M45.5 5H54.5V12H62V21H54.5V36H45.5V21H38V12H45.5Z" />
      <path d="M50 37C56 25 85 26 85 46C85 59 74 66 71 78H29C26 66 15 59 15 46C15 26 44 25 50 37Z" />
      <Shade
        shade={ink.shade}
        d="M72 31C80 33 83 39 83 46C83 58 73 65 69.5 77H57C62 63 77 56 72 31Z"
      />
      <path d="M50 38V60" fill="none" strokeLinecap="round" />
      <Base {...ink} />
    </>
  ),
};

/** A piece in the 100×100 square whose top left corner is the origin. */
export function PieceArt({ color, type }: { color: Color; type: PieceType }) {
  const ink = INK[color];
  return (
    <g fill={ink.fill} stroke={ink.outline} strokeWidth={4} strokeLinejoin="round">
      {SHAPES[type](ink)}
    </g>
  );
}
