// The slingshot's pointer: picks one of the player's caps, follows the pull, makes room for it at the
// edge of the screen and shoots on release. The game draws the board and the guide.
import { useRef, useState, type PointerEvent } from 'react';
import { tap } from '../telegram';
import {
  aim,
  DEFAULT_EXPONENT,
  DEFAULT_POWER,
  DEFAULT_PULL,
  DEFAULT_TOUCH,
  EDGE_GUTTER,
  edgeZoom,
  pick,
  type Box,
  type Point,
  type PowerSettings,
  type Shot,
  type Shots,
  type Zoom,
} from './aim';

interface Drag<Board, Seat> {
  capped: boolean;
  notified: boolean;
  id: number;
  cap: number;
  /** Where the pointer touched down, in CSS pixels on screen. */
  screen: Point;
  seat: Seat;
  board: Board;
  move: Shot | null;
}

export function useSlingshot<Board, Seat extends number>({
  shots,
  view,
  turn,
  board,
  player,
  capsOf,
  onShoot,
  limit = shots.max,
  pull = DEFAULT_PULL,
  touch = DEFAULT_TOUCH,
  power: { fixed, buzz, exponent = DEFAULT_EXPONENT } = DEFAULT_POWER,
  onZoom,
}: {
  shots: Shots;
  /** The SVG's view box. */
  view: Box;
  /** From the board to how the player sees it, and back. */
  turn: (p: Point) => Point;
  /** What is on the board: a drag ends if it changes. */
  board: Board;
  player: Seat | null;
  /** A seat's caps by number, null for one that is out of the game. */
  capsOf: (board: Board, seat: Seat) => readonly (Point | null)[];
  onShoot: ((move: Shot) => void) | undefined;
  limit?: number | undefined;
  pull?: number | undefined;
  touch?: number | undefined;
  power?: PowerSettings | undefined;
  /** Told the edge zoom of each drag. */
  onZoom?: ((zoom: Zoom | null) => void) | undefined;
}) {
  const field = useRef<SVGSVGElement>(null);
  const active = useRef<Drag<Board, Seat> | null>(null);
  const [preview, setPreview] = useState<Drag<Board, Seat> | null>(null);
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const drag = preview?.board === board && preview.seat === player ? preview : null;

  // Rereads the rectangle each time: during an edge zoom it is the transformed one.
  function at(e: PointerEvent) {
    const rect = field.current!.getBoundingClientRect();
    const scale = rect.width / view.width;
    const point = {
      x: (e.clientX - rect.left) / scale + view.left,
      y: (e.clientY - rect.top) / scale + view.top,
    };
    return { p: turn(point), scale };
  }
  function zoomFor(cap: Point, scale: number) {
    const rect = field.current!.getBoundingClientRect();
    const shown = turn(cap);
    const centre = {
      x: rect.left + (shown.x - view.left) * scale,
      y: rect.top + (shown.y - view.top) * scale,
    };
    const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
    // Keep the previous zoom limit for short lab pulls.
    return edgeZoom(centre, rect, viewport, pull + EDGE_GUTTER, pull <= 48 ? 0.85 : undefined);
  }
  function setZoomTo(next: Zoom | null) {
    setZoom(next);
    onZoom?.(next);
  }
  function down(e: PointerEvent<HTMLElement>) {
    if (!onShoot || player === null || active.current || e.button !== 0 || !e.isPrimary) return;
    const { p, scale } = at(e);
    const caps = capsOf(board, player);
    const cap = pick(caps, shots.radius, p, scale, touch);
    if (cap === null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const screen = { x: e.clientX, y: e.clientY };
    active.current = {
      id: e.pointerId,
      cap,
      screen,
      seat: player,
      board,
      move: null,
      capped: false,
      notified: false,
    };
    setPreview(active.current);
    setZoomTo(zoomFor(caps[cap]!, scale));
  }
  function cancel(e: PointerEvent) {
    if (active.current?.id !== e.pointerId) return;
    active.current = null;
    setPreview(null);
    setZoomTo(null);
  }
  function update(e: PointerEvent, release = false) {
    const current = active.current;
    if (!current || current.id !== e.pointerId) return;
    if (current.board !== board || current.seat !== player || !onShoot) return cancel(e);
    const { p, scale } = at(e);
    const shot = aim(
      shots,
      current.cap,
      capsOf(board, player)[current.cap]!,
      Math.hypot(e.clientX - current.screen.x, e.clientY - current.screen.y),
      p,
      scale,
      { pull, limit, fixed, exponent },
    );
    const move = shot?.move ?? null;
    if (!release) {
      if (shot?.capped && limit < shots.max && !current.notified && buzz) {
        tap();
        active.current = { ...current, notified: true };
      }
      setPreview({ ...current, move, capped: !!shot?.capped });
      return;
    }
    cancel(e);
    if (move) onShoot(move);
  }
  return {
    /** The SVG with `view` as its view box. */
    field,
    drag,
    /** The edge zoom, for the SVG. */
    style:
      drag && zoom
        ? { transform: `scale(${zoom.scale})`, transformOrigin: `${zoom.x}px ${zoom.y}px` }
        : undefined,
    /** For the element around the SVG, which takes the pointer. */
    handlers: {
      onPointerDown: down,
      onPointerMove: (e: PointerEvent) => update(e),
      onPointerUp: (e: PointerEvent) => update(e, true),
      onLostPointerCapture: cancel,
      onPointerCancel: cancel,
    },
  };
}
