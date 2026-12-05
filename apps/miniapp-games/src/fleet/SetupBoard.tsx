// Placing the fleet: it starts as a random valid fleet, so "Ready" works at once. Drag a ship to
// move it (its cells turn red where it doesn't fit, and dropping there puts it back), tap it to
// rotate it around its first cell (it shakes if it doesn't fit), or shuffle a new fleet. Nothing
// is sent until "Ready"; the server checks the fleet then, like any move.
import {
  CELL_COUNT,
  SIZE,
  fits,
  onGrid,
  randomFleet,
  shipCells,
  type Ship,
} from '@xesmona/games/fleet';
import { useRef, useState, type PointerEvent } from 'react';
import { tap } from '../telegram';
import type { CellState } from './cells';
import { moveShip } from './cells';
import {
  CELL,
  FLEET_COLORS,
  GRID_HEIGHT,
  GRID_WIDTH,
  GRID_X,
  GRID_Y,
  Grid,
  ShipShape,
  cellX,
  cellY,
} from './Grid';

interface Drag {
  index: number;
  /** Which cell of the ship (0 = its first) the finger holds. */
  grab: number;
  start: number;
  candidate: Ship;
  moved: boolean;
}

interface SetupBoardProps {
  sending: boolean;
  onReady: (fleet: Ship[]) => void;
}

export function SetupBoard({ sending, onReady }: SetupBoardProps) {
  const [ships, setShips] = useState(() => randomFleet(Math.random));
  const [drag, setDrag] = useState<Drag>();
  const [shaking, setShaking] = useState<number>();
  const svg = useRef<SVGSVGElement>(null);

  /** The grid cell under the pointer, or undefined outside the grid. */
  function cellAt(event: PointerEvent<SVGSVGElement>): number | undefined {
    const rect = svg.current?.getBoundingClientRect();
    if (!rect) return undefined;
    const x = ((event.clientX - rect.left) / rect.width) * GRID_WIDTH - GRID_X;
    const y = ((event.clientY - rect.top) / rect.height) * GRID_HEIGHT - GRID_Y;
    const column = Math.floor(x / CELL);
    const row = Math.floor(y / CELL);
    if (row < 0 || row >= SIZE || column < 0 || column >= SIZE) return undefined;
    return row * SIZE + column;
  }

  function onPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (sending) return;
    const cell = cellAt(event);
    if (cell === undefined) return;
    const index = ships.findIndex((ship) => shipCells(ship).includes(cell));
    const ship = ships[index];
    if (!ship) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      index,
      grab: shipCells(ship).indexOf(cell),
      start: cell,
      candidate: ship,
      moved: false,
    });
  }

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const ship = drag && ships[drag.index];
    if (!drag || !ship) return;
    const cell = cellAt(event);
    if (cell === drag.start && !drag.moved) return;
    const candidate = cell === undefined ? { ...ship, cell: -1 } : moveShip(ship, drag.grab, cell);
    setDrag({ ...drag, candidate, moved: true });
  }

  function replace(index: number, ship: Ship) {
    setShips(ships.map((old, i) => (i === index ? ship : old)));
  }

  function shake(index: number) {
    setShaking(undefined);
    // On the next frame, so a second failed tap restarts the animation.
    requestAnimationFrame(() => setShaking(index));
  }

  function onPointerUp() {
    const ship = drag && ships[drag.index];
    setDrag(undefined);
    if (!drag || !ship) return;
    if (!drag.moved) {
      const rotated = { ...ship, vertical: !ship.vertical };
      if (fits(ships, drag.index, rotated)) {
        tap();
        replace(drag.index, rotated);
      } else {
        shake(drag.index);
      }
      return;
    }
    // Dropped where it doesn't fit: it goes back where it was.
    if (fits(ships, drag.index, drag.candidate)) {
      tap();
      replace(drag.index, drag.candidate);
    }
  }

  const cells = Array<CellState>(CELL_COUNT).fill('empty');
  ships.forEach((ship, index) => {
    if (index === drag?.index && drag.moved) return;
    for (const cell of shipCells(ship)) cells[cell] = 'ship';
  });
  const candidateFits = drag ? fits(ships, drag.index, drag.candidate) : true;
  const still = ships.filter((_, index) => index !== shaking && index !== drag?.index);
  const shakingShip = shaking === undefined ? undefined : ships[shaking];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-tg-hint text-center text-sm">Drag a ship to move it, tap it to turn it.</p>
      <Grid
        label="Your fleet"
        cells={cells}
        ships={still}
        svgRef={svg}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(undefined)}
        className="max-w-[min(100%,calc(100dvh-16rem))]"
      >
        {drag && !drag.moved && ships[drag.index] && (
          <ShipShape ship={ships[drag.index] as Ship} color={FLEET_COLORS.ship} />
        )}
        {drag?.moved && (
          <g pointerEvents="none">
            {onGrid(drag.candidate)
              ? shipCells(drag.candidate).map((cell) => (
                  <rect
                    key={cell}
                    x={cellX(cell) + 1}
                    y={cellY(cell) + 1}
                    width={CELL - 2}
                    height={CELL - 2}
                    rx={6}
                    fill={candidateFits ? FLEET_COLORS.ship : FLEET_COLORS.hit}
                    opacity={0.5}
                  />
                ))
              : null}
            {onGrid(drag.candidate) && (
              <ShipShape
                ship={drag.candidate}
                color={candidateFits ? FLEET_COLORS.ship : FLEET_COLORS.hit}
                dashed
              />
            )}
          </g>
        )}
        {shakingShip && (
          <g
            key={`shake-${shaking}`}
            className="fleet-shake"
            onAnimationEnd={() => setShaking(undefined)}
          >
            <ShipShape ship={shakingShip} color={FLEET_COLORS.hit} />
          </g>
        )}
      </Grid>
      <div className="flex justify-center gap-3">
        <button
          type="button"
          className="bg-tg-surface rounded-xl px-4 py-2"
          disabled={sending}
          onClick={() => {
            tap();
            setShips(randomFleet(Math.random));
          }}
        >
          🔀 Shuffle
        </button>
        <button
          type="button"
          className="bg-tg-button text-tg-button-text rounded-xl px-6 py-2 font-semibold disabled:opacity-60"
          disabled={sending}
          onClick={() => onReady(ships)}
        >
          {sending ? 'Sending…' : 'Ready'}
        </button>
      </div>
    </div>
  );
}
