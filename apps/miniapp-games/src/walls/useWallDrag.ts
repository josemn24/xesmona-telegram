// Dragging a wall from the tray onto the board with pointer events (touch and mouse alike), as
// tried in the drag spike (docs/spikes/walls-drag-results.md): pointer capture on the piece,
// a ghost aimed 40 px above the pointer and snapped to the nearest anchor, haptics on each new
// anchor and on the drop. Which events start, move and end a drag is in drag.ts.
import type { Seat } from '@xesmona/games';
import type { Move, Orientation, State, WallsVariant } from '@xesmona/games/walls';
import { hapticFeedback } from '@tma.js/sdk-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { isDragPointer, reduceDrag, type DragAction } from './drag';
import type { Geometry, Point, WallPosition } from './geometry';
import { dropResult } from './placement';

/** How far above the pointer the ghost is drawn, in CSS px, so a thumb doesn't hide it. */
export const GHOST_OFFSET_PX = 40;

interface Drag {
  orientation: Orientation;
  pointerId: number;
  /** Snapped anchor, or null when off the board. */
  at: number | null;
  /** The point the ghost is aimed at, in board units. */
  aim: Point | null;
  /** Board units per CSS px, to draw the aim ring at a fixed screen size. */
  unitsPerPx: number;
}

export interface Ghost extends WallPosition {
  legal: boolean;
}

const haptic = {
  tick: () => {
    if (hapticFeedback.selectionChanged.isAvailable()) hapticFeedback.selectionChanged();
  },
  drop: () => {
    if (hapticFeedback.impactOccurred.isAvailable()) hapticFeedback.impactOccurred('medium');
  },
  error: () => {
    if (hapticFeedback.notificationOccurred.isAvailable()) {
      hapticFeedback.notificationOccurred('error');
    }
  },
};

/** A client (CSS px) point in the group's board units, through its transform (and 180° turn). */
function locate(
  snap: Geometry['snap'],
  group: SVGGElement | null,
  clientX: number,
  clientY: number,
) {
  const ctm = group?.getScreenCTM();
  if (!ctm) return { at: null, aim: null, unitsPerPx: 1 };
  const point = new DOMPoint(clientX, clientY - GHOST_OFFSET_PX).matrixTransform(ctm.inverse());
  const aim = { x: point.x, y: point.y };
  return { at: snap(aim), aim, unitsPerPx: 1 / Math.hypot(ctm.a, ctm.b) };
}

interface Options {
  /** The game's rules and board, and the board's geometry. */
  variant: WallsVariant;
  geometry: Geometry;
  state: State;
  /** The viewer's seat; dragging only starts when `enabled`. */
  seat: Seat | null;
  enabled: boolean;
  onPlace: (move: Move) => void;
}

export function useWallDrag({ variant, geometry, state, seat, enabled, onPlace }: Options) {
  const boardRef = useRef<SVGGElement>(null);
  const at = (clientX: number, clientY: number) =>
    locate(geometry.snap, boardRef.current, clientX, clientY);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [notice, setNotice] = useState<string>();
  // Mirrors `drag` for the event handlers, which can fire before React re-renders.
  const dragRef = useRef<Drag | null>(null);

  const update = (next: Drag | null) => {
    dragRef.current = next;
    setDrag(next);
  };
  const dispatch = (action: DragAction<Drag>) => update(reduceDrag(dragRef.current, action));

  // A disabled tray has no handlers, so a drag still open would never see its end: drop it.
  useEffect(() => {
    if (enabled || !dragRef.current) return;
    dragRef.current = reduceDrag(dragRef.current, { type: 'disable' });
    setDrag(dragRef.current);
  }, [enabled]);

  const onPointerDown = (orientation: Orientation) => (event: ReactPointerEvent<HTMLElement>) => {
    // A drag still open here lost its end (drag.ts): this press replaces it.
    if (!enabled || seat === null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setNotice(undefined);
    dispatch({
      type: 'down',
      drag: { orientation, pointerId: event.pointerId, ...at(event.clientX, event.clientY) },
    });
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const current = dragRef.current;
    if (!current || !isDragPointer(current, event.pointerId)) return;
    const changes = at(event.clientX, event.clientY);
    if (changes.at !== null && changes.at !== current.at) haptic.tick();
    dispatch({ type: 'move', pointerId: event.pointerId, changes });
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const current = dragRef.current;
    if (!current || !isDragPointer(current, event.pointerId) || seat === null) return;
    const dropped = at(event.clientX, event.clientY).at;
    dispatch({ type: 'end', pointerId: event.pointerId });
    const result = dropResult(state, seat, current.orientation, dropped, variant.rules);
    if ('notice' in result) {
      haptic.error();
      setNotice(result.notice);
      return;
    }
    haptic.drop();
    onPlace(result.place);
  };

  // pointercancel, or losing the capture mid-drag (it also fires after a normal pointerup,
  // when the drag is already over).
  const onCancel = (event: ReactPointerEvent<HTMLElement>) => {
    dispatch({ type: 'end', pointerId: event.pointerId });
  };

  const ghost: Ghost | null =
    drag && drag.at !== null && seat !== null
      ? {
          orientation: drag.orientation,
          at: drag.at,
          legal: variant.rules.canPlaceWall(state, seat, drag.orientation, drag.at),
        }
      : null;

  const handlers = (orientation: Orientation) => ({
    onPointerDown: onPointerDown(orientation),
    onPointerMove,
    onPointerUp,
    onPointerCancel: onCancel,
    onLostPointerCapture: onCancel,
  });

  return {
    boardRef,
    dragging: drag?.orientation ?? null,
    ghost,
    aim: drag?.aim ? { ...drag.aim, unitsPerPx: drag.unitsPerPx } : null,
    handlers,
    notice,
    clearNotice: () => setNotice(undefined),
  };
}
