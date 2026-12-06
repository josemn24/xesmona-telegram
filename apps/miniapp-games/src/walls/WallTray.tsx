// The two wall pieces (hurdles, like on the board) under the board. Pressing one starts a drag (useWallDrag); they're inert
// when the viewer can't place a wall.
import type { Orientation } from '@xesmona/games/walls';
import type { PointerEvent as ReactPointerEvent } from 'react';

type Handlers = Record<
  'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onLostPointerCapture',
  (event: ReactPointerEvent<HTMLElement>) => void
>;

interface WallTrayProps {
  enabled: boolean;
  /** The piece being dragged, shown faded. */
  dragging: Orientation | null;
  handlers: (orientation: Orientation) => Handlers;
}

const LABELS: Record<Orientation, string> = { h: 'Horizontal wall', v: 'Vertical wall' };

export function WallTray({ enabled, dragging, handlers }: WallTrayProps) {
  return (
    <div className="flex justify-center gap-6">
      {(['h', 'v'] as const).map((orientation) => (
        <div
          key={orientation}
          role="button"
          aria-label={`${LABELS[orientation]}: drag it onto the board`}
          aria-disabled={!enabled}
          className={`bg-tg-surface-strong flex h-14 w-24 touch-none items-center justify-center rounded-xl select-none ${
            enabled ? 'cursor-grab' : 'opacity-40'
          } ${dragging === orientation ? 'opacity-40' : ''}`}
          {...(enabled ? handlers(orientation) : {})}
        >
          <div
            className="rounded-full border-2 border-[#3a1d16]"
            style={{
              ...(orientation === 'h' ? { width: 64, height: 10 } : { width: 10, height: 40 }),
              background: 'repeating-linear-gradient(45deg, #e5484d 0 6px, #ffffff 6px 12px)',
            }}
          />
        </div>
      ))}
    </div>
  );
}
