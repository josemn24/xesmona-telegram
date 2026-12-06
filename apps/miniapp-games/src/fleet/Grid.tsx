// One 8×8 grid in SVG, columns A–H and rows 1–8: a sea of cells with what `cells` says on them,
// ships drawn on top, and hits and misses marked. It can be tapped (to shoot) or dragged on (to
// place ships, SetupBoard). New shots (`last`, `fresh`) animate once; the CSS is in index.css.
import { SIZE, cellName, columnOf, rowOf, shipCells, type Ship } from '@xesmona/games/fleet';
import { useId, type PointerEventHandler, type ReactNode, type Ref } from 'react';
import type { CellState } from './cells';

export const CELL = 40;
const LABEL = 22;
export const GRID_X = LABEL;
export const GRID_Y = LABEL;
export const GRID_WIDTH = LABEL + SIZE * CELL + 2;
export const GRID_HEIGHT = LABEL + SIZE * CELL + 2;

export const FLEET_COLORS = { ship: '#3e63dd', hit: '#e5484d' } as const;

const FILL: Record<CellState, string> = {
  empty: 'var(--fleet-sea)',
  ship: 'var(--fleet-sea)',
  miss: 'var(--fleet-calm)',
  hit: 'var(--fleet-hit)',
  sunk: 'var(--fleet-deep)',
  water: 'var(--fleet-calm)',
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

export type ShipTone = 'afloat' | 'sunk' | 'invalid';

const SHIP_PAINT: Record<
  ShipTone,
  { hull: string; deck: string; bridge: string; gun: string; edge: string }
> = {
  afloat: { hull: '#56626f', deck: '#8a97a4', bridge: '#e6ebf0', gun: '#2f3842', edge: '#1f2730' },
  sunk: { hull: '#34383d', deck: '#474c52', bridge: '#62666b', gun: '#26292d', edge: '#e5484d' },
  invalid: { hull: '#b8474b', deck: '#e07a7d', bridge: '#fbe3e4', gun: '#6e1f22', edge: '#5c1a1c' },
};

/** Inset of a ship from its cells: a little along it, more across it. */
const ALONG = 3;
const ACROSS = 7;

/** A ship's size when drawn: its length along, and its height across. */
const shipWidth = (length: number) => length * CELL - 2 * ALONG;
const SHIP_HEIGHT = CELL - 2 * ACROSS;

/**
 * A ship drawn horizontally from (0, 0), bow to the right: a hull with a pointed bow, a bridge
 * and gun turrets.
 */
function ShipBody({
  length,
  tone = 'afloat',
  ghost,
  className,
}: {
  length: number;
  tone?: ShipTone | undefined;
  /** Semi-transparent and dashed: a ship being dragged. */
  ghost?: boolean | undefined;
  className?: string | undefined;
}) {
  const w = shipWidth(length);
  const h = SHIP_HEIGHT;
  const bow = h * 0.9;
  const r = h * 0.35;
  const paint = SHIP_PAINT[tone];
  const hull = `M${r} 0H${w - bow}Q${w - bow * 0.25} 0 ${w} ${h / 2}Q${w - bow * 0.25} ${h} ${w - bow} ${h}H${r}Q0 ${h} 0 ${h - r}V${r}Q0 0 ${r} 0Z`;
  const bridgeAt = length >= 3 ? 1 : 0;
  const centre = (i: number) => i * CELL + CELL / 2 - ALONG;
  return (
    <g className={className} opacity={ghost ? 0.6 : 1}>
      <path
        d={hull}
        fill={paint.hull}
        stroke={paint.edge}
        strokeWidth={tone === 'afloat' ? 1 : 1.5}
        strokeDasharray={ghost ? '6 4' : undefined}
      />
      <rect x={5} y={h * 0.3} width={w - bow} height={h * 0.4} rx={h * 0.2} fill={paint.deck} />
      {Array.from({ length }, (_, i) =>
        i === bridgeAt ? (
          <g key={i}>
            <rect
              x={centre(i) - 11}
              y={h / 2 - 7}
              width={22}
              height={14}
              rx={3}
              fill={paint.bridge}
            />
            <rect x={centre(i) - 7} y={h / 2 - 3} width={14} height={3} rx={1.5} fill={paint.gun} />
          </g>
        ) : (
          <g key={i}>
            <line
              x1={centre(i)}
              y1={h / 2}
              x2={centre(i) + 10}
              y2={h / 2}
              stroke={paint.gun}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
            <circle cx={centre(i)} cy={h / 2} r={5.5} fill={paint.gun} />
          </g>
        ),
      )}
    </g>
  );
}

/** A ship drawn over its cells, turned for vertical ships (bow down). */
export function ShipShape({
  ship,
  tone,
  ghost,
  className,
}: {
  ship: Ship;
  tone?: ShipTone;
  ghost?: boolean;
  className?: string | undefined;
}) {
  const first = shipCells(ship)[0] ?? 0;
  const transform = ship.vertical
    ? `translate(${cellX(first) + CELL - ACROSS} ${cellY(first) + ALONG}) rotate(90)`
    : `translate(${cellX(first) + ALONG} ${cellY(first) + ACROSS})`;
  return (
    <g transform={transform} pointerEvents="none">
      <ShipBody length={ship.length} tone={tone} ghost={ghost} className={className} />
    </g>
  );
}

/**
 * A small ship on its own, for a fleet's list: faded and burnt when sunk. In a flex row it takes
 * a share of the width by its length (up to 10px a cell), so a fleet stays on one line and
 * shrinks on narrow screens.
 */
export function ShipIcon({ length, sunk }: { length: number; sunk: boolean }) {
  return (
    <svg
      viewBox={`-1 -1 ${shipWidth(length) + 2} ${SHIP_HEIGHT + 2}`}
      className={`h-auto min-w-0 ${sunk ? 'opacity-60' : ''}`}
      style={{ flex: `${length} 1 0`, maxWidth: length * 10 }}
      aria-hidden
    >
      <ShipBody length={length} tone={sunk ? 'sunk' : 'afloat'} />
    </svg>
  );
}

/** A burst of fire at a cell's centre: a hit. */
function Burst({ cell, animate }: { cell: number; animate: boolean }) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const radius = i % 2 === 0 ? 14 : 7;
    return `${(Math.cos(angle) * radius).toFixed(2)},${(Math.sin(angle) * radius).toFixed(2)}`;
  }).join(' ');
  return (
    <g
      transform={`translate(${cellX(cell) + CELL / 2} ${cellY(cell) + CELL / 2})`}
      pointerEvents="none"
    >
      <g className={animate ? 'fleet-boom' : undefined}>
        <polygon points={points} fill="#f76b15" stroke="#7a2a05" strokeWidth={1} />
        <circle r={5.5} fill="#ffd60a" />
      </g>
    </g>
  );
}

/**
 * Smoke rising from a sunk ship's cell: puffs off to one corner, so the turret under it still
 * shows. The puffs of neighbouring cells drift out of step.
 */
function Smoke({ cell }: { cell: number }) {
  return (
    <g
      transform={`translate(${cellX(cell) + CELL / 2} ${cellY(cell) + CELL / 2})`}
      pointerEvents="none"
    >
      <g
        className="fleet-smoke"
        fill="var(--fleet-smoke)"
        style={{ animationDelay: `${(cell % 4) * -0.6}s` }}
      >
        <circle cx={8} cy={-9} r={4.5} />
        <circle cx={12} cy={-14} r={3.5} />
        <circle cx={5} cy={-15} r={2.5} />
      </g>
    </g>
  );
}

interface GridProps {
  label: string;
  cells: readonly CellState[];
  /** Ships to draw: your own fleet, sunk ships, or every ship at the end. */
  ships?: readonly Ship[];
  /** The last shot at this grid, highlighted. */
  last?: number | undefined;
  /** Other shots that arrived with the last update (a bot's run), highlighted more lightly. */
  fresh?: readonly number[];
  /** A shot sent and not answered yet. */
  pending?: number | undefined;
  /** Tapping a cell shoots at it; undefined when the grid can't be tapped now. */
  onCell?: ((cell: number) => void) | undefined;
  /** No waves: a grid you only watch (your own fleet), so it doesn't draw the eye. */
  quiet?: boolean;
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
  quiet = false,
  className = '',
  svgRef,
  children,
  ...pointer
}: GridProps) {
  // Two grids share the page, so the pattern and clip ids are per grid.
  const id = useId();
  const waves = `${id}-waves`;
  const open = `${id}-open`;
  const isNew = (cell: number) => cell === last || fresh.includes(cell);
  const openSea = cells.flatMap((state, cell) =>
    state === 'empty' || state === 'ship' ? [cell] : [],
  );

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${GRID_WIDTH} ${GRID_HEIGHT}`}
      className={`mx-auto block w-full touch-none select-none ${className}`}
      role="grid"
      aria-label={label}
      {...pointer}
    >
      <defs>
        <pattern id={waves} width={20} height={12} patternUnits="userSpaceOnUse">
          <path
            d="M0 8Q5 4 10 8T20 8"
            fill="none"
            stroke="var(--fleet-foam)"
            strokeWidth={1.5}
            strokeLinecap="round"
            opacity={0.35}
          />
        </pattern>
        <clipPath id={open}>
          {openSea.map((cell) => (
            <rect
              key={cell}
              x={cellX(cell) + 1}
              y={cellY(cell) + 1}
              width={CELL - 2}
              height={CELL - 2}
              rx={5}
            />
          ))}
        </clipPath>
      </defs>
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
          <rect
            key={cell}
            x={x + 1}
            y={y + 1}
            width={CELL - 2}
            height={CELL - 2}
            rx={5}
            fill={FILL[state]}
            role="gridcell"
            aria-label={`${cellName(cell)}: ${cell === pending ? 'sending' : LABELS[state]}`}
            aria-disabled={!canShoot}
            className={canShoot ? 'fleet-target cursor-pointer' : undefined}
            onClick={() => canShoot && onCell(cell)}
          />
        );
      })}
      {/* Waves on the open sea, drifting: one wide patterned strip clipped to its cells. */}
      {!quiet && (
        <g clipPath={`url(#${open})`} pointerEvents="none">
          <rect
            className="fleet-waves"
            x={GRID_X - 20}
            y={GRID_Y}
            width={SIZE * CELL + 40}
            height={SIZE * CELL}
            fill={`url(#${waves})`}
          />
        </g>
      )}
      {cells.map((state, cell) =>
        state === 'miss' ? (
          <g key={`miss-${cell}`} pointerEvents="none">
            <circle
              cx={cellX(cell) + CELL / 2}
              cy={cellY(cell) + CELL / 2}
              r={7}
              fill="none"
              stroke="var(--fleet-splash)"
              strokeWidth={2}
            />
            <circle
              cx={cellX(cell) + CELL / 2}
              cy={cellY(cell) + CELL / 2}
              r={2.5}
              fill="var(--fleet-splash)"
            />
            {isNew(cell) && (
              <circle
                className="fleet-ripple"
                cx={cellX(cell) + CELL / 2}
                cy={cellY(cell) + CELL / 2}
                r={14}
                fill="none"
                stroke="var(--fleet-splash)"
                strokeWidth={2}
              />
            )}
          </g>
        ) : null,
      )}
      {ships.map((ship) => {
        const sunk = shipCells(ship).every((cell) => cells[cell] === 'sunk');
        const justSunk = sunk && shipCells(ship).some(isNew);
        return (
          <ShipShape
            // The key changes when it sinks, so the sinking animation starts on a fresh element.
            key={`${ship.cell}-${ship.length}-${ship.vertical}-${sunk}`}
            ship={ship}
            tone={sunk ? 'sunk' : 'afloat'}
            className={justSunk ? 'fleet-sinking' : undefined}
          />
        );
      })}
      {cells.map((state, cell) =>
        state === 'hit' ? (
          <Burst key={`burst-${cell}`} cell={cell} animate={isNew(cell)} />
        ) : state === 'sunk' ? (
          <Smoke key={`smoke-${cell}`} cell={cell} />
        ) : null,
      )}
      {cells.map((_, cell) =>
        isNew(cell) ? (
          <rect
            key={`new-${cell}`}
            x={cellX(cell) + 1}
            y={cellY(cell) + 1}
            width={CELL - 2}
            height={CELL - 2}
            rx={5}
            fill="none"
            stroke="var(--color-tg-button)"
            strokeWidth={cell === last ? 3 : 2}
            strokeDasharray={cell === last ? undefined : '5 4'}
            pointerEvents="none"
          />
        ) : null,
      )}
      {pending !== undefined && (
        <g
          transform={`translate(${cellX(pending) + CELL / 2} ${cellY(pending) + CELL / 2})`}
          stroke="var(--color-tg-button)"
          strokeWidth={2.5}
          strokeLinecap="round"
          fill="none"
          pointerEvents="none"
        >
          <g className="fleet-aim">
            <circle r={10} />
            <path d="M0 -15V-6M0 6V15M-15 0H-6M6 0H15" />
          </g>
        </g>
      )}
      {children}
    </svg>
  );
}
