// A Walls board in SVG, 9×9 for Walls and 9×11 for Wall Race: grooved squares, walls, pawns, the
// viewer's pawn targets and the ghost of a wall being dragged. In Walls seat 1 sees it turned
// 180°, so each player's pawn starts at the bottom; in Wall Race both start there. Sized to fit
// the viewport with the tray, without page scroll (iOS expanded ≈ 742 px).
import type { Outcome, Seat } from '@xesmona/games';
import type { State, WallsVariant } from '@xesmona/games/walls';
import { motion } from 'motion/react';
import type { Ref } from 'react';
import { CELL, GROOVE, type Geometry, type Point, type WallPosition } from './geometry';
import type { Ghost } from './useWallDrag';

/** Pawn colours by seat, like the chat's ⚪ and ⚫, each with an outline for both themes. */
export const PAWN_COLORS = [
  { fill: '#f2f2f2', stroke: '#2b2b2b' },
  { fill: '#2b2b2b', stroke: '#f2f2f2' },
] as const;

const PAD = 28;
const WALL_WIDTH = GROOVE + 4;
const ILLEGAL = '#e5484d';

interface BoardProps {
  /** The game's board and notation, and the board's geometry. */
  variant: WallsVariant;
  geometry: Geometry;
  /** For the board's accessible name. */
  name: string;
  state: State;
  outcome: Outcome;
  /** Turned 180° (seat 1 in Walls). */
  flipped: boolean;
  /** Squares the viewer's pawn can move to now; empty when it can't move. */
  targets: readonly number[];
  onMove: (to: number) => void;
  ghost: Ghost | null;
  aim: (Point & { unitsPerPx: number }) | null;
  /** The board group, for mapping pointers into board units. */
  groupRef: Ref<SVGGElement>;
}

/** A wall's bar, shortened so its round caps stay inside the grooves. */
function bar(geometry: Geometry, wall: WallPosition) {
  const { x1, y1, x2, y2 } = geometry.wallLine(wall);
  const inset = GROOVE / 2;
  return wall.orientation === 'h'
    ? { x1: x1 + inset, y1, x2: x2 - inset, y2 }
    : { x1, y1: y1 + inset, x2, y2: y2 - inset };
}

export function Board({
  variant,
  geometry,
  name,
  state,
  outcome,
  flipped,
  targets,
  onMove,
  ghost,
  aim,
  groupRef,
}: BoardProps) {
  const { board, notation } = variant;
  const { width, height, squareCentre } = geometry;
  const last = state.last;
  // Both seats racing to the same row get one finish line; otherwise each goal row in its pawn's
  // colours: seat 0 heads for the top edge, seat 1 for the bottom one.
  const sharedGoal = board.goalRows[0] === board.goalRows[1];
  const goalY = (seat: Seat) => (board.goalRows[seat] === 0 ? -PAD + 6 : height + PAD - 14);
  const winner = outcome && outcome !== 'draw' ? outcome.winner : null;
  const placed = (['h', 'v'] as const).flatMap((orientation) =>
    state.walls[orientation].map((at) => ({ orientation, at })),
  );
  const isLast = (wall: WallPosition) =>
    last?.kind === 'wall' && last.orientation === wall.orientation && last.at === wall.at;

  return (
    <svg
      viewBox={`${-PAD} ${-PAD} ${width + 2 * PAD} ${height + 2 * PAD}`}
      className="mx-auto block w-full touch-none select-none"
      // Fits the width, or the height left once the header, status line and tray are placed.
      style={{
        maxWidth: `calc((100dvh - 19rem) * ${(width + 2 * PAD) / (height + 2 * PAD)})`,
      }}
      role="grid"
      aria-label={`${name} board`}
    >
      <g ref={groupRef} transform={flipped ? `rotate(180 ${width / 2} ${height / 2})` : undefined}>
        <rect
          x={-PAD}
          y={-PAD}
          width={width + 2 * PAD}
          height={height + 2 * PAD}
          rx={32}
          // The grooves between squares show this colour.
          fill="var(--color-tg-surface-strong)"
        />
        {sharedGoal ? (
          <rect
            x={CELL / 2}
            y={goalY(0)}
            width={width - CELL}
            height={8}
            rx={4}
            fill="var(--color-tg-button)"
          />
        ) : (
          ([0, 1] as const).map((seat: Seat) => (
            <rect
              key={`goal-${seat}`}
              x={CELL / 2}
              y={goalY(seat)}
              width={width - CELL}
              height={8}
              rx={4}
              fill={PAWN_COLORS[seat].fill}
              stroke={PAWN_COLORS[seat].stroke}
              strokeWidth={2}
            />
          ))
        )}
        {Array.from({ length: board.squares }, (_, sq) => {
          const { x, y } = squareCentre(sq);
          const lastPawn = last?.kind === 'pawn' && last.to === sq;
          return (
            <rect
              key={sq}
              x={x - CELL / 2 + GROOVE / 2}
              y={y - CELL / 2 + GROOVE / 2}
              width={CELL - GROOVE}
              height={CELL - GROOVE}
              rx={12}
              fill="var(--color-tg-bg)"
              stroke={lastPawn ? 'var(--color-tg-hint)' : 'none'}
              strokeWidth={lastPawn ? 6 : 0}
            />
          );
        })}
        {placed.map((wall) => (
          <line
            key={`${wall.orientation}${wall.at}`}
            {...bar(geometry, wall)}
            stroke={isLast(wall) ? 'var(--color-tg-button)' : 'var(--color-tg-hint)'}
            strokeWidth={WALL_WIDTH}
            strokeLinecap="round"
          />
        ))}
        {([0, 1] as const).map((seat) => {
          const { x, y } = squareCentre(state.pawns[seat]);
          return (
            <motion.g
              key={`pawn-${seat}`}
              initial={false}
              animate={{ x, y }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            >
              <circle
                r={30}
                fill={PAWN_COLORS[seat].fill}
                stroke={winner === seat ? 'var(--color-tg-button)' : PAWN_COLORS[seat].stroke}
                strokeWidth={winner === seat ? 10 : 4}
              />
            </motion.g>
          );
        })}
        {targets.map((sq) => {
          const { x, y } = squareCentre(sq);
          return (
            <rect
              key={`target-${sq}`}
              x={x - CELL / 2 + GROOVE / 2 + 4}
              y={y - CELL / 2 + GROOVE / 2 + 4}
              width={CELL - GROOVE - 8}
              height={CELL - GROOVE - 8}
              rx={10}
              fill="transparent"
              stroke="var(--color-tg-button)"
              strokeWidth={5}
              strokeDasharray="14 10"
              role="button"
              aria-label={`Move to ${notation.squareName(sq)}`}
              className="cursor-pointer"
              onClick={() => onMove(sq)}
            />
          );
        })}
        {ghost && (
          <line
            {...bar(geometry, ghost)}
            stroke={ghost.legal ? 'var(--color-tg-button)' : ILLEGAL}
            strokeOpacity={0.6}
            strokeWidth={WALL_WIDTH}
            strokeLinecap="round"
            pointerEvents="none"
          />
        )}
        {aim && (
          <circle
            cx={aim.x}
            cy={aim.y}
            r={8 * aim.unitsPerPx}
            fill="none"
            stroke="var(--color-tg-text)"
            strokeWidth={2 * aim.unitsPerPx}
            pointerEvents="none"
          />
        )}
      </g>
    </svg>
  );
}
