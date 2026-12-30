// The chess board in SVG: tap a piece, then its square. It gets the pieces, the legal moves and
// what to mark, and knows no rules (docs/games/chess.md). Its colours don't follow the Telegram
// theme: the pieces have to read the same on both square colours, in light and dark.
import { useState, type CSSProperties } from 'react';
import { PieceArt } from './pieces';
import { Promotion } from './Promotion';
import { NONE, current, promote, tapSquare, targetsOf, type Options } from './selection';
import {
  BOARD,
  CELL,
  SIZE,
  isLight,
  placeOf,
  slidesOf,
  squaresOnScreen,
  type Move,
  type Piece,
  type Square,
  type Step,
} from './squares';

const LIGHT = '#dde5ec';
const DARK = '#7c98b3';
const LAST = '#f2c230';
const SELECTED = '#1f8a4c';
const CHECK = '#e5484d';

const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' } as const;
const COLORS = { w: 'white', b: 'black' } as const;

interface BoardProps extends Options {
  /** Black at the bottom. */
  turned: boolean;
  /** The last move, to mark it and to slide its piece. */
  last: Step | null;
  /** Changes with every move, so the same piece can slide again. */
  ply: number;
  /** The king in check. */
  check: Square | null;
  /** The header has clocks, which leave less height for the board. */
  clocks?: boolean;
  onMove: (move: Move) => void;
  /** Any tap that selects a piece or moves it. */
  onTap?: () => void;
}

export function Board({
  turned,
  last,
  ply,
  check,
  clocks = false,
  onMove,
  onTap,
  ...options
}: BoardProps) {
  const [stored, setSelection] = useState(NONE);
  const selection = current(stored, options);
  const { pieces, player } = options;
  const at = new Map(pieces.map((piece) => [piece.square, piece]));
  const slides = new Map(slidesOf(last, pieces).map((step) => [step.to, step.from]));
  const selected =
    selection.kind === 'piece'
      ? selection.square
      : selection.kind === 'promotion'
        ? selection.from
        : null;
  const targets = selection.kind === 'piece' ? targetsOf(selection.square, options) : [];
  const reachable = new Set(targets.map((target) => target.square));
  const squares = squaresOnScreen(turned);
  const corner = (square: Square) => {
    const { column, row } = placeOf(square, turned);
    return { x: column * CELL, y: row * CELL };
  };

  function onSquare(square: Square) {
    const next = tapSquare(selection, square, options);
    setSelection(next.selection);
    if (next.move || next.selection.kind !== 'none') onTap?.();
    if (next.move) onMove(next.move);
  }

  /** How far from its square a piece starts, for the slide. */
  function slideOf({ square }: Piece): CSSProperties | undefined {
    const from = slides.get(square);
    if (!from) return undefined;
    const [a, b] = [corner(from), corner(square)];
    return { '--dx': `${a.x - b.x}px`, '--dy': `${a.y - b.y}px` } as CSSProperties;
  }

  return (
    <svg
      viewBox={`0 0 ${BOARD} ${BOARD}`}
      className="mx-auto block w-full touch-manipulation rounded-lg select-none"
      // Fits the width, or the height left for the board, whichever is smaller. The Lab sets
      // the variable to try the compact sheet's height.
      style={{
        maxWidth: `calc(var(--chess-height, 100dvh) - ${clocks ? '15.25rem' : '13rem'})`,
      }}
      role="group"
      aria-label="Chess board"
    >
      {squares.map((square) => {
        const { x, y } = corner(square);
        const light = isLight(square);
        return (
          <g key={square}>
            <rect x={x} y={y} width={CELL} height={CELL} fill={light ? LIGHT : DARK} />
            {last && (square === last.from || square === last.to) && (
              <rect x={x} y={y} width={CELL} height={CELL} fill={LAST} fillOpacity={0.55} />
            )}
          </g>
        );
      })}

      {/* The king in check stands on a red square with a spiked disc: a shape no other mark has. */}
      {check && (
        <g transform={`translate(${corner(check).x + CELL / 2} ${corner(check).y + CELL / 2})`}>
          <rect x={-50} y={-50} width={CELL} height={CELL} fill={CHECK} fillOpacity={0.4} />
          {[0, 30, 60].map((angle) => (
            <rect
              key={angle}
              x={-35}
              y={-35}
              width={70}
              height={70}
              fill={CHECK}
              transform={`rotate(${angle})`}
            />
          ))}
        </g>
      )}
      {selected && (
        <rect
          x={corner(selected).x + 4}
          y={corner(selected).y + 4}
          width={CELL - 8}
          height={CELL - 8}
          fill={SELECTED}
          fillOpacity={0.35}
          stroke={SELECTED}
          strokeWidth={8}
        />
      )}

      {/* Coordinates, over the marks and under the pieces. */}
      {squares.map((square, i) => {
        const { x, y } = corner(square);
        const ink = isLight(square) ? '#4f6a84' : '#f1f5f8';
        return (
          <g key={square} fontSize={19} fontWeight={600} fill={ink} aria-hidden>
            {i % SIZE === 0 && (
              <text x={x + 5} y={y + 20}>
                {square.charAt(1)}
              </text>
            )}
            {i >= SIZE * (SIZE - 1) && (
              <text x={x + CELL - 5} y={y + CELL - 6} textAnchor="end">
                {square.charAt(0)}
              </text>
            )}
          </g>
        );
      })}

      {/* Pieces that slide are drawn last, over the ones they pass. */}
      {[...pieces]
        .sort((a, b) => Number(slides.has(a.square)) - Number(slides.has(b.square)))
        .map((piece) => {
          const { x, y } = corner(piece.square);
          const slide = slideOf(piece);
          return (
            <g
              key={`${piece.square}${piece.color}${piece.type}${slide ? ply : ''}`}
              transform={`translate(${x} ${y})`}
            >
              <g className={slide && 'chess-slide'} style={slide}>
                <PieceArt color={piece.color} type={piece.type} />
              </g>
            </g>
          );
        })}

      {targets.map(({ square, capture }) => {
        const { x, y } = corner(square);
        const centre = { cx: x + CELL / 2, cy: y + CELL / 2 };
        return capture ? (
          <circle key={square} {...centre} r={43} fill="none" stroke={SELECTED} strokeWidth={9} />
        ) : (
          <circle key={square} {...centre} r={15} fill={SELECTED} />
        );
      })}

      {squares.map((square) => {
        const piece = at.get(square);
        const can = reachable.has(square) || (player !== null && piece?.color === player);
        return (
          <rect
            key={square}
            {...corner(square)}
            width={CELL}
            height={CELL}
            fill="transparent"
            role="button"
            aria-label={piece ? `${square}, ${COLORS[piece.color]} ${NAMES[piece.type]}` : square}
            aria-disabled={!can}
            aria-pressed={square === selected}
            data-square={square}
            className={can ? 'cursor-pointer' : undefined}
            onClick={() => onSquare(square)}
          />
        );
      })}

      {selection.kind === 'promotion' && player && (
        <Promotion
          color={player}
          at={placeOf(selection.to, turned)}
          onCancel={() => setSelection(NONE)}
          onChoose={(type) => {
            const move = promote(selection, type, options);
            setSelection(NONE);
            if (!move) return;
            onTap?.();
            onMove(move);
          }}
        />
      )}
    </svg>
  );
}
