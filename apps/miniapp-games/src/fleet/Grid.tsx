// One 8×8 grid in SVG, columns A–H and rows 1–8. It draws what `cells` says, ships as rounded
// outlines on top, and can be tapped (to shoot) or dragged on (to place ships, SetupBoard).
import { SIZE, cellName, columnOf, rowOf, shipCells, type Ship } from '@xesmona/games/fleet';
import type { PointerEventHandler, ReactNode, Ref } from 'react';
import type { CellState } from './cells';

export const CELL = 40;
const LABEL = 22;
export const GRID_X = LABEL;
export const GRID_Y = LABEL;
export const GRID_WIDTH = LABEL + SIZE * CELL + 2;
export const GRID_HEIGHT = LABEL + SIZE * CELL + 2;

export const FLEET_COLORS = { ship: '#3e63dd', hit: '#e5484d' } as const;

const FILL: Record<CellState, string> = {
  empty: 'var(--color-tg-surface)',
  ship: 'var(--color-tg-surface-strong)',
  miss: 'var(--color-tg-surface)',
  hit: FLEET_COLORS.hit,
  sunk: FLEET_COLORS.hit,
  water: 'var(--color-tg-secondary)',
};

const LABELS: Record<CellState, string> = {
  empty: 'unknown',
  ship: 'ship',
  miss: 'miss',
  hit: 'hit',
  sunk: 'sunk ship',
  water: 'water',
};

export const cellX = (cell: number) => GRID_X + columnOf(cell) * CELL;
export const cellY = (cell: number) => GRID_Y + rowOf(cell) * CELL;

/** A ship's outline: a rounded rectangle over its cells. */
export function ShipShape({
  ship,
  color,
  dashed,
}: {
  ship: Ship;
  color: string;
  dashed?: boolean;
}) {
  const cells = shipCells(ship);
  const first = cells[0] ?? 0;
  const across = ship.vertical ? 1 : ship.length;
  const down = ship.vertical ? ship.length : 1;
  return (
    <rect
      x={cellX(first) + 4}
      y={cellY(first) + 4}
      width={across * CELL - 8}
      height={down * CELL - 8}
      rx={12}
      fill="none"
      stroke={color}
      strokeWidth={4}
      strokeDasharray={dashed ? '8 6' : undefined}
      pointerEvents="none"
    />
  );
}

interface GridProps {
  label: string;
  cells: readonly CellState[];
  /** Ships to outline: your own fleet, sunk ships, or every ship at the end. */
  ships?: readonly Ship[];
  /** The last shot at this grid, highlighted. */
  last?: number | undefined;
  /** Other shots that arrived with the last update (a bot's run), highlighted more lightly. */
  fresh?: readonly number[];
  /** A shot sent and not answered yet. */
  pending?: number | undefined;
  /** Tapping a cell shoots at it; undefined when the grid can't be tapped now. */
  onCell?: ((cell: number) => void) | undefined;
  className?: string;
  svgRef?: Ref<SVGSVGElement>;
  onPointerDown?: PointerEventHandler<SVGSVGElement>;
  onPointerMove?: PointerEventHandler<SVGSVGElement>;
  onPointerUp?: PointerEventHandler<SVGSVGElement>;
  onPointerCancel?: PointerEventHandler<SVGSVGElement>;
  /** Drawn on top (a ship being dragged). */
  children?: ReactNode;
}

export function Grid({
  label,
  cells,
  ships = [],
  last,
  fresh = [],
  pending,
  onCell,
  className = '',
  svgRef,
  children,
  ...pointer
}: GridProps) {
  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${GRID_WIDTH} ${GRID_HEIGHT}`}
      className={`mx-auto block w-full touch-none select-none ${className}`}
      role="grid"
      aria-label={label}
      {...pointer}
    >
      {Array.from({ length: SIZE }, (_, i) => (
        <g key={`label-${i}`} fill="var(--color-tg-hint)" fontSize={13} textAnchor="middle">
          <text x={GRID_X + i * CELL + CELL / 2} y={LABEL - 7}>
            {String.fromCharCode(65 + i)}
          </text>
          <text x={LABEL / 2 - 1} y={GRID_Y + i * CELL + CELL / 2 + 5}>
            {i + 1}
          </text>
        </g>
      ))}
      {cells.map((state, cell) => {
        const x = cellX(cell);
        const y = cellY(cell);
        const canShoot = onCell !== undefined && state === 'empty' && cell !== pending;
        return (
          <g key={cell}>
            <rect
              x={x + 1}
              y={y + 1}
              width={CELL - 2}
              height={CELL - 2}
              rx={6}
              fill={FILL[state]}
              opacity={state === 'sunk' ? 0.55 : 1}
              stroke={cell === last || fresh.includes(cell) ? 'var(--color-tg-button)' : 'none'}
              strokeWidth={cell === last ? 3 : 2}
              strokeDasharray={cell !== last && fresh.includes(cell) ? '5 4' : undefined}
              role="gridcell"
              aria-label={`${cellName(cell)}: ${cell === pending ? 'sending' : LABELS[state]}`}
              aria-disabled={!canShoot}
              className={canShoot ? 'cursor-pointer' : undefined}
              onClick={() => canShoot && onCell(cell)}
            />
            {state === 'miss' && (
              <circle
                cx={x + CELL / 2}
                cy={y + CELL / 2}
                r={5}
                fill="var(--color-tg-hint)"
                pointerEvents="none"
              />
            )}
            {(state === 'hit' || state === 'sunk') && (
              <path
                d={`M${x + 12} ${y + 12}L${x + CELL - 12} ${y + CELL - 12}M${x + CELL - 12} ${y + 12}L${x + 12} ${y + CELL - 12}`}
                stroke="#ffffff"
                strokeWidth={4}
                strokeLinecap="round"
                pointerEvents="none"
              />
            )}
            {cell === pending && (
              <circle
                cx={x + CELL / 2}
                cy={y + CELL / 2}
                r={9}
                fill="none"
                stroke="var(--color-tg-button)"
                strokeWidth={3}
                className="animate-pulse"
                pointerEvents="none"
              />
            )}
          </g>
        );
      })}
      {ships.map((ship) => (
        <ShipShape
          key={`${ship.cell}-${ship.length}-${ship.vertical}`}
          ship={ship}
          color={FLEET_COLORS.ship}
        />
      ))}
      {children}
    </svg>
  );
}
