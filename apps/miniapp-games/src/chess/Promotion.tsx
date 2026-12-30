// What a pawn becomes: the four pieces in a column from its square, over the dimmed board. A tap
// anywhere else, or on the cross, cancels the move.
import { PieceArt } from './pieces';
import { BOARD, CELL, type Color, type Place, type PromotionType } from './squares';

const CHOICES = [
  ['q', 'Queen'],
  ['n', 'Knight'],
  ['r', 'Rook'],
  ['b', 'Bishop'],
] as const satisfies readonly (readonly [PromotionType, string])[];

const CROSS = 60;

interface PromotionProps {
  color: Color;
  /** Where the pawn arrives: the top row, or the bottom one seen from the other side. */
  at: Place;
  onChoose: (piece: PromotionType) => void;
  onCancel: () => void;
}

export function Promotion({ color, at, onChoose, onCancel }: PromotionProps) {
  const down = at.row === 0;
  const x = at.column * CELL;
  const height = CHOICES.length * CELL + CROSS;
  const top = down ? 0 : BOARD - height;
  const crossY = down ? height - CROSS / 2 : top + CROSS / 2;
  return (
    <g role="dialog" aria-label="Choose a piece">
      <rect width={BOARD} height={BOARD} fill="#000" fillOpacity={0.5} onClick={onCancel} />
      <rect x={x} y={top} width={CELL} height={height} rx={12} fill="#f4f6f8" />
      {CHOICES.map(([type, name], i) => (
        <g
          key={type}
          transform={`translate(${x} ${down ? i * CELL : BOARD - (i + 1) * CELL})`}
          role="button"
          aria-label={name}
          className="cursor-pointer"
          onClick={() => onChoose(type)}
        >
          <rect width={CELL} height={CELL} rx={12} fill="transparent" />
          <PieceArt color={color} type={type} />
        </g>
      ))}
      <g role="button" aria-label="Cancel" className="cursor-pointer" onClick={onCancel}>
        <rect x={x} y={crossY - CROSS / 2} width={CELL} height={CROSS} fill="transparent" />
        <path
          d={`M${x + 38} ${crossY - 12}l24 24m0 -24l-24 24`}
          stroke="#4a5562"
          strokeWidth={6}
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}
