// 4×5 dots in SVG: tap between two dots to draw a line. Boxes fill with their owner's colour, and
// lines drawn since the last update (yours, the opponent's or the bot's run) are highlighted.
// Sized to fit the compact iOS sheet (~500 px tall) and the desktop window (ADR 0007).
import type { Seat } from '@xesmona/games';
import {
  COLS,
  HORIZONTAL_COUNT,
  LINE_COUNT,
  ROWS,
  type State,
} from '@xesmona/games/dots-and-boxes';
import { useState } from 'react';

const GAP = 100;
const MARGIN = 30;
const WIDTH = COLS * GAP + 2 * MARGIN;
const HEIGHT = ROWS * GAP + 2 * MARGIN;
/** Thickness of a line's tap area, in viewBox units (about a finger at phone sizes). */
const HIT = 44;

export const BOX_COLORS = { red: '#e5484d', blue: '#3e63dd' } as const;

interface BoardProps {
  state: State;
  /** The seat that starts the round has red boxes. */
  starting: Seat;
  /** Lines can be tapped (it's the viewer's turn). */
  canPlay: boolean;
  onPlay: (line: number) => void;
}

const dot = (row: number, col: number) => ({ x: MARGIN + col * GAP, y: MARGIN + row * GAP });

/** A line's two end points, from its index (horizontal lines first, as in the engine). */
function ends(line: number) {
  if (line < HORIZONTAL_COUNT) {
    const row = Math.floor(line / COLS);
    const col = line % COLS;
    return { from: dot(row, col), to: dot(row, col + 1), across: true };
  }
  const index = line - HORIZONTAL_COUNT;
  const row = Math.floor(index / (COLS + 1));
  const col = index % (COLS + 1);
  return { from: dot(row, col), to: dot(row + 1, col), across: false };
}

const LINES = Array.from({ length: LINE_COUNT }, (_, line) => ({ line, ...ends(line) }));

/** The lines drawn in `next` and not in `previous`. */
function newLines(previous: readonly boolean[], next: readonly boolean[]): Set<number> {
  return new Set(next.flatMap((drawn, line) => (drawn && !previous[line] ? [line] : [])));
}

export function Board({ state, starting, canPlay, onPlay }: BoardProps) {
  const color = (seat: Seat) => (seat === starting ? BOX_COLORS.red : BOX_COLORS.blue);
  // Derived from the previous lines during render (React's pattern for state from props).
  const [seen, setSeen] = useState(state.lines);
  const [fresh, setFresh] = useState<Set<number>>(() => new Set());
  if (seen !== state.lines) {
    setFresh(newLines(seen, state.lines));
    setSeen(state.lines);
  }

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="mx-auto block w-full touch-manipulation select-none"
      // Fits the width, or the height left for the board, whichever is smaller.
      style={{ maxWidth: `calc((100dvh - 13rem) * ${WIDTH} / ${HEIGHT})` }}
      role="grid"
      aria-label="Dots and boxes board"
    >
      {state.boxes.map((owner, box) => {
        if (owner === null) return null;
        const { x, y } = dot(Math.floor(box / COLS), box % COLS);
        return (
          <rect
            key={`box-${box}`}
            x={x + 8}
            y={y + 8}
            width={GAP - 16}
            height={GAP - 16}
            rx={10}
            fill={color(owner)}
            opacity={0.85}
          />
        );
      })}
      {LINES.map(({ line, from, to }) => {
        const drawn = state.lines[line];
        return (
          <line
            key={`line-${line}`}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            strokeLinecap="round"
            stroke={
              drawn
                ? fresh.has(line)
                  ? 'var(--color-tg-button)'
                  : 'var(--color-tg-text)'
                : 'var(--color-tg-hint)'
            }
            strokeWidth={drawn ? 10 : 3}
            strokeDasharray={drawn ? undefined : '4 10'}
            opacity={drawn ? 1 : 0.5}
          />
        );
      })}
      {Array.from({ length: (ROWS + 1) * (COLS + 1) }, (_, i) => {
        const { x, y } = dot(Math.floor(i / (COLS + 1)), i % (COLS + 1));
        return <circle key={`dot-${i}`} cx={x} cy={y} r={9} fill="var(--color-tg-text)" />;
      })}
      {LINES.map(({ line, from, to, across }) => {
        if (state.lines[line]) return null;
        // The tap area stops short of the dots, so a tap near a dot isn't ambiguous.
        const x = across ? from.x + 12 : from.x - HIT / 2;
        const y = across ? from.y - HIT / 2 : from.y + 12;
        return (
          <rect
            key={`hit-${line}`}
            x={x}
            y={y}
            width={across ? to.x - from.x - 24 : HIT}
            height={across ? HIT : to.y - from.y - 24}
            fill="transparent"
            role="button"
            aria-label={`${across ? 'Horizontal' : 'Vertical'} line ${line + 1}`}
            aria-disabled={!canPlay}
            className={canPlay ? 'cursor-pointer' : undefined}
            onClick={() => canPlay && onPlay(line)}
          />
        );
      })}
    </svg>
  );
}
