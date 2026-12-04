// Drag spike (Phase 4 step A): drag a wall over a 9×9 board inside Telegram's webviews.
// Answers: does pointer capture hold, does a drag scroll or close the Mini App, is a 40 px
// ghost offset right for a thumb. Throwaway code, never merged.
// Open with `?startapp=spike` in Telegram, or `?spike` in the local browser.
import { hapticFeedback } from '@tma.js/sdk-react';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { EventLog, useSpikeLog } from './EventLog';
import {
  BOARD,
  CELL,
  SIZE,
  anchorRowCol,
  clientToBoard,
  overlaps,
  pxPerUnit,
  snap,
  wallLine,
  type Orientation,
  type Point,
  type Wall,
} from './geometry';

const OFFSETS = [0, 24, 40, 56] as const;
const GROOVE = 10;
const WALL_WIDTH = 16;
const ILLEGAL = '#e5484d';

interface Drag {
  orientation: Orientation;
  pointerId: number;
  /** Snapped anchor, or null when off the board. */
  at: number | null;
  /** The point the ghost is aimed at (pointer minus offset), in board units. */
  aim: Point | null;
  /** Board units per CSS px, to draw the aim marker at a fixed screen size. */
  unitsPerPx: number;
}

const haptic = {
  tick: () => {
    if (hapticFeedback.selectionChanged.isAvailable()) hapticFeedback.selectionChanged();
  },
  drop: () => {
    if (hapticFeedback.impactOccurred.isAvailable()) hapticFeedback.impactOccurred('medium');
  },
  error: () => {
    if (hapticFeedback.notificationOccurred.isAvailable())
      hapticFeedback.notificationOccurred('error');
  },
};

const anchorName = (at: number | null) => {
  if (at === null) return 'off';
  const { row, column } = anchorRowCol(at);
  return `${at} (r${row} c${column})`;
};

export function DragSpike() {
  const { entries, counts, log, count, clear, setDragging } = useSpikeLog();
  const [walls, setWalls] = useState<Wall[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [offset, setOffset] = useState<number>(40);
  const [seat1, setSeat1] = useState(false);
  const [notice, setNotice] = useState('');
  const boardGroup = useRef<SVGGElement>(null);
  // Mirrors `drag` for the event handlers, which can fire before React re-renders.
  const dragRef = useRef<Drag | null>(null);

  const update = (next: Drag | null) => {
    dragRef.current = next;
    setDragging(next !== null);
    setDrag(next);
  };

  const locate = (event: ReactPointerEvent): Pick<Drag, 'at' | 'aim' | 'unitsPerPx'> => {
    const group = boardGroup.current;
    if (!group) return { at: null, aim: null, unitsPerPx: 1 };
    // The offset is in CSS px "up the screen"; the group's CTM turns it into board units,
    // including the 180° turn in the seat 1 view.
    const aim = clientToBoard(group, event.clientX, event.clientY - offset);
    return { at: aim ? snap(aim) : null, aim, unitsPerPx: 1 / pxPerUnit(group) };
  };

  const onPointerDown = (orientation: Orientation) => (event: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current) return;
    event.preventDefault();
    let captured = false;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
      captured = event.currentTarget.hasPointerCapture(event.pointerId);
    } catch (error) {
      log(`setPointerCapture threw: ${String(error)}`, { bad: true });
    }
    log(`down ${orientation} ${event.pointerType} capture=${captured}`, { bad: !captured });
    setNotice('');
    update({ orientation, pointerId: event.pointerId, ...locate(event) });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const current = dragRef.current;
    if (!current || event.pointerId !== current.pointerId) return;
    count('moves');
    const next = { ...current, ...locate(event) };
    if (next.at !== null && next.at !== current.at) haptic.tick();
    update(next);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const current = dragRef.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const { at } = { ...current, ...locate(event) };
    const captured = event.currentTarget.hasPointerCapture(event.pointerId);
    update(null);
    if (at === null) {
      haptic.error();
      setNotice('Dropped off the board');
      log(`up off board (capture=${captured})`);
      return;
    }
    const wall = { orientation: current.orientation, at };
    if (overlaps(walls, wall)) {
      haptic.error();
      setNotice('That wall overlaps another one');
      log(`up illegal ${wall.orientation} at ${anchorName(at)}`);
      return;
    }
    haptic.drop();
    setWalls((current) => [...current, wall]);
    log(`up placed ${wall.orientation} at ${anchorName(at)} (capture=${captured})`);
  };

  const onCancel = (event: ReactPointerEvent<HTMLElement>) => {
    const current = dragRef.current;
    const counter = event.type === 'pointercancel' ? 'pointercancel' : 'lostpointercapture';
    // lostpointercapture also fires after a normal pointerup; only a live drag is a problem.
    if (!current || event.pointerId !== current.pointerId) {
      if (counter === 'pointercancel') log('pointercancel (no drag)', { bad: true, counter });
      return;
    }
    update(null);
    haptic.error();
    setNotice(`Drag cancelled (${event.type})`);
    log(`${event.type} during drag at ${anchorName(current.at)}`, { bad: true, counter });
  };

  const ghost = drag && drag.at !== null ? { orientation: drag.orientation, at: drag.at } : null;
  const ghostLegal = ghost ? !overlaps(walls, ghost) : false;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-2 p-3 select-none">
      <h1 className="text-center text-lg font-bold">Walls drag spike</h1>

      <svg
        viewBox={`${-GROOVE} ${-GROOVE} ${BOARD + 2 * GROOVE} ${BOARD + 2 * GROOVE}`}
        className="mx-auto block w-full touch-none"
        style={{ maxWidth: 'calc(100dvh - 22rem)' }}
        aria-label="Spike board"
      >
        <g ref={boardGroup} transform={seat1 ? `rotate(180 ${BOARD / 2} ${BOARD / 2})` : undefined}>
          <rect
            x={-GROOVE}
            y={-GROOVE}
            width={BOARD + 2 * GROOVE}
            height={BOARD + 2 * GROOVE}
            rx={24}
            fill="var(--color-tg-secondary)"
          />
          {Array.from({ length: SIZE * SIZE }, (_, index) => (
            <rect
              key={index}
              x={(index % SIZE) * CELL + GROOVE / 2}
              y={Math.floor(index / SIZE) * CELL + GROOVE / 2}
              width={CELL - GROOVE}
              height={CELL - GROOVE}
              rx={10}
              fill="var(--color-tg-bg)"
            />
          ))}
          {/* Row 0 marker, to see the seat 1 turn. */}
          <circle cx={BOARD / 2} cy={CELL / 2} r={22} fill="var(--color-tg-hint)" />
          {walls.map((wall) => (
            <line
              key={`${wall.orientation}${wall.at}`}
              {...wallLine(wall)}
              stroke="var(--color-tg-button)"
              strokeWidth={WALL_WIDTH}
              strokeLinecap="round"
            />
          ))}
          {ghost && (
            <line
              {...wallLine(ghost)}
              stroke={ghostLegal ? 'var(--color-tg-button)' : ILLEGAL}
              strokeOpacity={0.6}
              strokeWidth={WALL_WIDTH}
              strokeLinecap="round"
            />
          )}
          {drag?.aim && (
            <circle
              cx={drag.aim.x}
              cy={drag.aim.y}
              r={8 * drag.unitsPerPx}
              fill="none"
              stroke="var(--color-tg-text)"
              strokeWidth={2 * drag.unitsPerPx}
            />
          )}
        </g>
      </svg>

      <p className="h-5 text-center text-sm text-red-500">{notice}</p>

      <div className="flex justify-center gap-6">
        {(['h', 'v'] as const).map((orientation) => (
          <div
            key={orientation}
            role="button"
            aria-label={orientation === 'h' ? 'Horizontal wall' : 'Vertical wall'}
            className={`bg-tg-secondary flex h-16 w-24 touch-none items-center justify-center rounded-lg ${
              drag?.orientation === orientation ? 'opacity-40' : ''
            }`}
            onPointerDown={onPointerDown(orientation)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onCancel}
            onLostPointerCapture={onCancel}
          >
            <div
              className="bg-tg-button rounded-full"
              style={orientation === 'h' ? { width: 64, height: 8 } : { width: 8, height: 48 }}
            />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
        <span className="text-tg-hint">Offset</span>
        {OFFSETS.map((value) => (
          <button
            key={value}
            type="button"
            className={`rounded px-2 py-1 ${value === offset ? 'bg-tg-button text-tg-button-text' : 'bg-tg-secondary'}`}
            onClick={() => setOffset(value)}
          >
            {value}
          </button>
        ))}
        <button
          type="button"
          className={`rounded px-2 py-1 ${seat1 ? 'bg-tg-button text-tg-button-text' : 'bg-tg-secondary'}`}
          onClick={() => setSeat1((value) => !value)}
        >
          Seat 1 view
        </button>
        <button
          type="button"
          className="bg-tg-secondary rounded px-2 py-1"
          onClick={() => setWalls([])}
        >
          Clear walls
        </button>
        <button type="button" className="bg-tg-secondary rounded px-2 py-1" onClick={clear}>
          Clear log
        </button>
      </div>

      <EventLog entries={entries} counts={counts} />
    </main>
  );
}
