// Which pointer events change a wall drag (useWallDrag). Pure: tested without a DOM.
//
// A drag ends on its own pointer's pointerup or pointercancel. If that end never arrives (the
// webview drops it, or the tray loses its handlers while disabled), the drag must not outlive
// it: a new press replaces it, and disabling the tray drops it. Before this, a lost end kept the
// drag open, so every later press was ignored and walls couldn't be placed for the rest of the
// game while pawn moves still worked.

export interface PointerDrag {
  pointerId: number;
}

export type DragAction<D extends PointerDrag> =
  /** A press on a tray piece: always starts a new drag, replacing any one left open. */
  | { type: 'down'; drag: D }
  /** The pointer moved: only the drag's own pointer updates it. */
  | { type: 'move'; pointerId: number; changes: Partial<Omit<D, 'pointerId'>> }
  /** pointerup, pointercancel or lostpointercapture: only the drag's own pointer ends it. */
  | { type: 'end'; pointerId: number }
  /** The viewer can no longer place a wall (not their turn, a move on its way, no walls). */
  | { type: 'disable' };

/** Whether the pointer is the one dragging. */
export const isDragPointer = (drag: PointerDrag | null, pointerId: number) =>
  drag !== null && drag.pointerId === pointerId;

export function reduceDrag<D extends PointerDrag>(
  current: D | null,
  action: DragAction<D>,
): D | null {
  switch (action.type) {
    case 'down':
      return action.drag;
    case 'move':
      return current && isDragPointer(current, action.pointerId)
        ? { ...current, ...action.changes }
        : current;
    case 'end':
      return isDragPointer(current, action.pointerId) ? null : current;
    case 'disable':
      return null;
  }
}
