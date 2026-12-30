// Only reachable in a Vite development build, at `?chessLab=1`: the chess board with positions
// written by hand, to try how it looks and feels before the rules exist (docs/plans/chess.md).
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { tap } from '../telegram';
import { Board } from './Board';
import { SAMPLES, mirrored, play } from './samples';
import type { Color, Move } from './squares';

const THEMES = {
  Dark: { bg: '#17212b', text: '#f5f5f5', hint: '#708499', button: '#5288c1' },
  Light: { bg: '#ffffff', text: '#000000', hint: '#707579', button: '#3390ec' },
  Black: { bg: '#000000', text: '#ffffff', hint: '#98989e', button: '#3e88f7' },
} as const;
type Theme = keyof typeof THEMES;

/** The height iOS gives a Mini App before it is expanded (ADR 0007). */
const COMPACT = '500px';

const styleOf = (theme: Theme, compact: boolean) => {
  const { bg, text, hint, button } = THEMES[theme];
  return {
    '--tg-theme-bg-color': bg,
    '--tg-theme-text-color': text,
    '--tg-theme-hint-color': hint,
    '--tg-theme-button-color': button,
    '--tg-theme-button-text-color': '#ffffff',
    ...(compact && { '--chess-height': COMPACT }),
  } as CSSProperties;
};

function Choice({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`flex-1 rounded-xl px-3 py-2 ${on ? 'bg-tg-button text-tg-button-text' : 'bg-tg-surface'}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const describeMove = ({ from, to, promotion }: Move) =>
  `Played ${from}–${to}${promotion ? ` = ${promotion.toUpperCase()}` : ''}`;

export default function Lab() {
  const [index, setIndex] = useState(0);
  const [color, setColor] = useState<Color>('w');
  const [turned, setTurned] = useState(false);
  const [played, setPlayed] = useState<Move | null>(null);
  const [theme, setTheme] = useState<Theme>('Dark');
  const [compact, setCompact] = useState(false);
  // Counts moves and resets, so the board slides each move once.
  const [ply, setPly] = useState(0);
  const [side, setSide] = useState(0);
  const holder = useRef<HTMLDivElement>(null);

  const original = SAMPLES[index]!;
  const sample = color === 'w' ? original : mirrored(original);

  useLayoutEffect(() => {
    const board = holder.current?.querySelector('svg');
    if (!board) return;
    const observer = new ResizeObserver(() => setSide(board.getBoundingClientRect().width / 8));
    observer.observe(board);
    return () => observer.disconnect();
    // Another position or colour is another board.
  }, [index, color]);

  function reset() {
    setPlayed(null);
    setPly(ply + 1);
  }

  const status = played
    ? describeMove(played)
    : sample.moves.length === 0
      ? 'Checkmate'
      : sample.check
        ? 'Check! Your turn'
        : 'Your turn';

  return (
    <div className="min-h-dvh bg-tg-bg text-tg-text" style={styleOf(theme, compact)}>
      <main className="mx-auto flex max-w-md flex-col gap-3 p-4 text-sm">
        <header className="flex justify-between">
          <strong>{sample.name}</strong>
          <span className="text-tg-hint tabular-nums">{side.toFixed(0)} px a square</span>
        </header>
        <div ref={holder}>
          <Board
            key={`${index}${color}`}
            pieces={played ? play(sample.pieces, played) : sample.pieces}
            moves={played ? [] : sample.moves}
            player={played ? null : sample.player}
            turned={turned}
            last={played ?? sample.last}
            ply={ply}
            check={played ? null : sample.check}
            onTap={tap}
            onMove={(move) => {
              setPlayed(move);
              setPly(ply + 1);
            }}
          />
        </div>
        <p className="text-center text-lg font-semibold" aria-live="polite">
          {status}
        </p>
        <p className="text-tg-hint text-center">{sample.hint}</p>
        <div className="flex gap-2">
          <Choice on={false} onClick={reset}>
            Back to the start
          </Choice>
          <Choice on={turned} onClick={() => setTurned(!turned)}>
            Turn the board
          </Choice>
        </div>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Position">
          {SAMPLES.map(({ name }, i) => (
            <Choice
              key={name}
              on={i === index}
              onClick={() => {
                setIndex(i);
                reset();
              }}
            >
              {name}
            </Choice>
          ))}
        </div>
        <div className="flex gap-2" role="group" aria-label="Colour">
          {(['w', 'b'] as const).map((c) => (
            <Choice
              key={c}
              on={c === color}
              onClick={() => {
                setColor(c);
                setTurned(c === 'b');
                reset();
              }}
            >
              {c === 'w' ? 'Play White' : 'Play Black'}
            </Choice>
          ))}
        </div>
        <div className="flex gap-2" role="group" aria-label="Theme">
          {(Object.keys(THEMES) as Theme[]).map((name) => (
            <Choice key={name} on={name === theme} onClick={() => setTheme(name)}>
              {name}
            </Choice>
          ))}
        </div>
        <Choice on={compact} onClick={() => setCompact(!compact)}>
          Board at the compact sheet&apos;s height
        </Choice>
      </main>
    </div>
  );
}
