// The 11×11 board in SVG, with stones on the crossings. Cells are about 31 px on a phone, less than a
// fingertip, so the stone goes down on lifting the finger: sliding first moves it, drawn above the finger,
// and leaving the board cancels it (docs/games/five-in-a-row.md). It knows no rules.
import type { Seat } from '@xesmona/games';
import { SIZE } from '@xesmona/games/five-in-a-row';
import { hapticFeedback } from '@tma.js/sdk-react';
import { useRef, type PointerEvent } from 'react';
import { isDragPointer, reduceDrag, type PointerDrag } from '../walls/drag';
import { BOARD, CELL, cellName, nearestCell, pointOf } from './points';

/** How far above the finger the stone goes while dragging, in CSS px, as in Walls. */
const LIFT_PX = 40;
/**
 * A press that moves less than this, in CSS px, is a tap: the stone stays under it. About half a cell,
 * so a shaky tap doesn't lift the stone to another one.
 */
const TAP_SLOP_PX = 16;

const RADIUS = 43;
const WOOD = '#dcb478';
const LINE = '#7a5a30';
const REFUSED = '#d92d20';
const MARK = '#1f6fd6';
export const STONES = {
  black: { fill: '#1b1d21', edge: '#000000', mark: '#ffffff' },
  white: { fill: '#fbfaf6', edge: '#8a8576', mark: '#1b1d21' },
} as const;

export interface Stone {
  cell: number;
  seat: Seat;
}

interface BoardProps {
  stones: readonly Stone[];
  /** The seat with the black stones: the one that started the round. */
  black: Seat;
  /** The seat to play here now, or null when a press does nothing. */
  player: Seat | null;
  /** Where the stone under the finger would go, and whether it can. */
  aim: { cell: number; legal: boolean } | null;
  /** The finger is on another cell, or on none: off the board, or gone. */
  onAim: (cell: number | null) => void;
  /** A stone on `cell`, on lifting the finger. */
  onPlay: (cell: number) => void;
  /** The winning stones, from end to end. */
  line: readonly number[] | null;
  /** A cell to point out, for the Lab. */
  target?: number | null;
  /** The header has clocks, which leave less height for the board. */
  clocks?: boolean;
}

interface Press extends PointerDrag {
  x: number;
  y: number;
  dragging: boolean;
}

export function Board({
  stones,
  black,
  player,
  aim,
  onAim,
  onPlay,
  line,
  target = null,
  clocks = false,
}: BoardProps) {
  const svg = useRef<SVGSVGElement>(null);
  const press = useRef<Press | null>(null);
  // The last cell aimed at in this press: events can come faster than renders.
  const aimed = useRef<number | null>(null);

  const colorOf = (seat: Seat) => (seat === black ? 'black' : 'white');
  const taken = new Map(stones.map(({ cell, seat }) => [cell, seat]));
  const last = stones.at(-1);

  function aimAt(clientX: number, clientY: number) {
    const ctm = svg.current?.getScreenCTM();
    if (!ctm) return;
    const cell = nearestCell(new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse()));
    if (cell === aimed.current) return;
    aimed.current = cell;
    if (cell !== null && hapticFeedback.selectionChanged.isAvailable())
      hapticFeedback.selectionChanged();
    onAim(cell);
  }

  function onPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (player === null || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { pointerId, clientX: x, clientY: y } = event;
    press.current = reduceDrag(press.current, {
      type: 'down',
      drag: { pointerId, x, y, dragging: false },
    });
    aimed.current = null;
    aimAt(x, y);
  }

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const { pointerId, clientX, clientY, pointerType } = event;
    const current = press.current;
    if (player === null || !current || !isDragPointer(current, pointerId)) return;
    if (!current.dragging) {
      if (Math.hypot(clientX - current.x, clientY - current.y) < TAP_SLOP_PX) return;
      press.current = reduceDrag(current, { type: 'move', pointerId, changes: { dragging: true } });
    }
    // A mouse hides nothing, so there the stone stays under the pointer.
    aimAt(clientX, clientY - (pointerType === 'mouse' ? 0 : LIFT_PX));
  }

  function onPointerEnd(event: PointerEvent<SVGSVGElement>) {
    if (!isDragPointer(press.current, event.pointerId)) return;
    press.current = reduceDrag(press.current, { type: 'end', pointerId: event.pointerId });
    const cell = aimed.current;
    aimed.current = null;
    onAim(null);
    if (event.type === 'pointerup' && cell !== null && player !== null) onPlay(cell);
  }

  const ghost = aim && player !== null ? { ...pointOf(aim.cell), ...aim } : null;
  const ends = line && line.length > 1 ? [pointOf(line[0]!), pointOf(line.at(-1)!)] : null;

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${BOARD} ${BOARD}`}
      // Its own drags: the page doesn't scroll from the board.
      className="mx-auto block w-full touch-none rounded-lg select-none"
      // Fits the width, or the height left for the board, whichever is smaller. The Lab sets
      // the variable to try the compact sheet's height.
      style={{ maxWidth: `calc(var(--five-height, 100dvh) - ${clocks ? '11.25rem' : '9rem'})` }}
      role="group"
      aria-label="Five in a row board"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
    >
      <rect width={BOARD} height={BOARD} fill={WOOD} />
      {Array.from({ length: SIZE }, (_, i) => {
        const [at, from, to] = [i * CELL + CELL / 2, CELL / 2, BOARD - CELL / 2];
        return (
          <g key={i} stroke={LINE} strokeWidth={3} strokeLinecap="square">
            <line x1={from} x2={to} y1={at} y2={at} />
            <line x1={at} x2={at} y1={from} y2={to} />
          </g>
        );
      })}

      {target !== null && (
        <circle
          cx={pointOf(target).x}
          cy={pointOf(target).y}
          r={30}
          fill="none"
          stroke={MARK}
          strokeWidth={12}
        />
      )}

      {/* Lines through the aimed cell, to read its row and column around the finger. */}
      {ghost && (
        <g stroke={ghost.legal ? MARK : REFUSED} strokeWidth={10} strokeOpacity={0.55} aria-hidden>
          <line x1={0} x2={BOARD} y1={ghost.y} y2={ghost.y} />
          <line x1={ghost.x} x2={ghost.x} y1={0} y2={BOARD} />
        </g>
      )}

      {stones.map(({ cell, seat }) => {
        const { x, y } = pointOf(cell);
        const color = STONES[colorOf(seat)];
        return (
          <g key={cell} transform={`translate(${x} ${y})`}>
            <g className={cell === last?.cell ? 'five-place' : undefined}>
              <circle r={RADIUS} fill={color.fill} stroke={color.edge} strokeWidth={3} />
              {cell === last?.cell && !line && (
                <circle r={15} fill="none" stroke={color.mark} strokeWidth={8} />
              )}
            </g>
          </g>
        );
      })}
      {ends && (
        <line
          x1={ends[0]!.x}
          y1={ends[0]!.y}
          x2={ends[1]!.x}
          y2={ends[1]!.y}
          stroke={MARK}
          strokeWidth={18}
          strokeLinecap="round"
        />
      )}

      {ghost && player !== null && (
        <g transform={`translate(${ghost.x} ${ghost.y})`} aria-hidden>
          {ghost.legal ? (
            <circle
              r={RADIUS}
              fill={STONES[colorOf(player)].fill}
              fillOpacity={0.6}
              stroke={MARK}
              strokeWidth={9}
            />
          ) : (
            // A cross, so it doesn't depend on the colour.
            <path
              d="M-26 -26 L26 26 M26 -26 L-26 26"
              stroke={REFUSED}
              strokeWidth={16}
              strokeLinecap="round"
            />
          )}
        </g>
      )}

      {/* For screen readers and keyboards. A finger or a mouse goes through the board's pointer events,
          and its click has a `detail`. */}
      {Array.from({ length: SIZE * SIZE }, (_, cell) => {
        const { x, y } = pointOf(cell);
        const seat = taken.get(cell);
        return (
          <rect
            key={cell}
            x={x - CELL / 2}
            y={y - CELL / 2}
            width={CELL}
            height={CELL}
            fill="transparent"
            role="button"
            aria-label={seat === undefined ? cellName(cell) : `${cellName(cell)}, ${colorOf(seat)}`}
            aria-disabled={player === null || seat !== undefined}
            data-cell={cellName(cell)}
            className={player === null ? undefined : 'cursor-pointer'}
            onClick={(event) => {
              if (event.detail === 0 && player !== null) onPlay(cell);
            }}
          />
        );
      })}
    </svg>
  );
}
