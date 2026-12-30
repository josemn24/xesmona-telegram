// The pieces a player has taken and their lead in material, under their name.
import type { Color, Piece, PieceType } from './squares';
import { leadOf, lostBy } from './material';
import { PieceArt } from './pieces';

/** Pieces of the same kind overlap, in the units of `PieceArt` (100 to a piece). */
const SAME = 32;
const NEXT = 72;
/** The empty margin at the sides of the widest piece, the queen. */
const MARGIN = 4;

const NAMES: Record<PieceType, string> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
};

export function Captured({ by, pieces }: { by: Color; pieces: readonly Piece[] }) {
  const theirs = by === 'w' ? 'b' : 'w';
  const taken = lostBy(theirs, pieces);
  const lead = leadOf(by, pieces);
  const placed = taken.reduce<{ type: PieceType; x: number }[]>((row, type) => {
    const before = row.at(-1);
    const x = before ? before.x + (before.type === type ? SAME : NEXT) : -MARGIN;
    return [...row, { type, x }];
  }, []);
  const width = (placed.at(-1)?.x ?? 0) + 100 - MARGIN;
  return (
    // Always the same height, so that the first capture doesn't move the board.
    <span className="flex h-4 min-w-0 items-center gap-1 text-xs font-normal">
      {placed.length > 0 && (
        // On the board's colour, where both colours of pieces read well in every theme. It shrinks
        // when there are too many to fit.
        <svg
          viewBox={`0 0 ${width} 100`}
          className="h-4 min-w-0 rounded-sm bg-[#7c98b3]"
          style={{ width: `${width / 100}rem` }}
          role="img"
          aria-label={`Taken: ${taken.map((type) => NAMES[type]).join(', ')}`}
        >
          {placed.map((piece, i) => (
            <g key={i} transform={`translate(${piece.x} 0)`}>
              <PieceArt color={theirs} type={piece.type} />
            </g>
          ))}
        </svg>
      )}
      {lead > 0 && <span className="text-tg-hint shrink-0 tabular-nums">+{lead}</span>}
    </span>
  );
}
