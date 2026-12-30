// Only reachable in a Vite development build, at `?chessLab=1`: chess for two people on one device
// or against the bot, from the start or from a position with something to try (docs/plans/chess.md). No server.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { BOT_LEVELS, BOT_LEVEL_NAMES, type BotLevel } from '@xesmona/games';
import { applyMove, checkedKing, chess, colorOf, ending, legalMoves } from '@xesmona/games/chess';
import type { BoardMove, Ending, State } from '@xesmona/games/chess';
import { feel, tap } from '../telegram';
import { Board } from './Board';
import { SAMPLES } from './samples';
import { piecesOf } from './squares';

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

const NAMES = { w: 'White', b: 'Black' } as const;
const DRAWS: Partial<Record<Ending['reason'], string>> = {
  stalemate: 'stalemate',
  repetition: 'third repetition',
  fifty_moves: '50 moves',
  few_pieces: 'too few pieces to mate',
};

function statusOf(state: State, end: Ending | null, inCheck: boolean): string {
  if (end?.winner != null) return `Checkmate: ${NAMES[colorOf(state, end.winner)]} wins!`;
  if (end) return `Draw: ${DRAWS[end.reason] ?? end.reason}`;
  return `${inCheck ? 'Check! ' : ''}${NAMES[colorOf(state, state.turn)]} to move`;
}

export default function Lab() {
  const [index, setIndex] = useState(0);
  // Every state of the game, to take a move back.
  const [states, setStates] = useState<State[]>([SAMPLES[0]!.state]);
  const [turned, setTurned] = useState(false);
  const [following, setFollowing] = useState(false);
  const [theme, setTheme] = useState<Theme>('Dark');
  /** Who plays Black: a level of the bot, or a person. */
  const [level, setLevel] = useState<BotLevel | null>(null);
  const [compact, setCompact] = useState(false);
  const [clocks, setClocks] = useState(false);
  const [side, setSide] = useState(0);
  const holder = useRef<HTMLDivElement>(null);

  const sample = SAMPLES[index]!;
  const state = states.at(-1)!;
  const end = ending(state);
  const check = checkedKing(state);
  const color = colorOf(state, state.turn);
  const botsTurn = level !== null && !end && color === 'b';

  useLayoutEffect(() => {
    const board = holder.current?.querySelector('svg');
    if (!board) return;
    const observer = new ResizeObserver(() => setSide(board.getBoundingClientRect().width / 8));
    observer.observe(board);
    return () => observer.disconnect();
    // Another position is another board.
  }, [index]);

  function open(i: number) {
    setIndex(i);
    setStates([SAMPLES[i]!.state]);
  }
  function play(move: BoardMove) {
    const next = applyMove(state, state.turn, move);
    // The board only offers legal moves.
    if (!next.ok) throw new Error(`${move.from}${move.to}: ${next.reason}`);
    setStates([...states, next.state]);
    const over = ending(next.state);
    if (over) feel({ kind: 'gameOver', result: over.winner === null ? 'draw' : 'won' });
  }

  function undo() {
    const left = states.slice(0, -1);
    // Against the bot, back to the person's last turn.
    while (level && left.length > 1 && colorOf(left.at(-1)!, left.at(-1)!.turn) === 'b') left.pop();
    if (left.length > 0) setStates(left);
  }
  useEffect(() => {
    if (!botsTurn) return;
    // Once the person's piece has slid to its square.
    const id = setTimeout(() => play(chess.chooseMove(state, state.turn, level)), 250);
    return () => clearTimeout(id);
  });

  return (
    <div className="min-h-dvh bg-tg-bg text-tg-text" style={styleOf(theme, compact)}>
      <main className="mx-auto flex max-w-md flex-col gap-3 p-4 text-sm">
        <header className="flex justify-between">
          <strong>{sample.name}</strong>
          <span className="text-tg-hint tabular-nums">{side.toFixed(0)} px a square</span>
        </header>
        <div ref={holder}>
          <Board
            key={index}
            pieces={piecesOf(state.fen)}
            moves={legalMoves(state)}
            player={end || botsTurn ? null : color}
            turned={following ? color === 'b' : turned}
            last={state.last}
            ply={states.length}
            check={check}
            clocks={clocks}
            onTap={tap}
            onMove={play}
          />
        </div>
        <p className="text-center text-lg font-semibold" aria-live="polite">
          {statusOf(state, end, check !== null)}
        </p>
        <p className="text-tg-hint text-center">{sample.hint}</p>
        <div className="flex gap-2">
          <Choice on={false} onClick={undo}>
            Undo
          </Choice>
          <Choice on={false} onClick={() => open(index)}>
            Restart
          </Choice>
        </div>
        <div className="flex gap-2">
          <Choice
            on={turned && !following}
            onClick={() => {
              setTurned(!turned);
              setFollowing(false);
            }}
          >
            Black at the bottom
          </Choice>
          <Choice on={following} onClick={() => setFollowing(!following)}>
            Turn every move
          </Choice>
        </div>
        <div className="flex gap-2" role="group" aria-label="Black">
          <Choice on={level === null} onClick={() => setLevel(null)}>
            Two people
          </Choice>
          {BOT_LEVELS.map((name) => (
            <Choice key={name} on={name === level} onClick={() => setLevel(name)}>
              Bot, {BOT_LEVEL_NAMES[name]}
            </Choice>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Position">
          {SAMPLES.map(({ name }, i) => (
            <Choice key={name} on={i === index} onClick={() => open(i)}>
              {name}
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
        <div className="flex gap-2">
          <Choice on={compact} onClick={() => setCompact(!compact)}>
            Board at the compact sheet&apos;s height
          </Choice>
          <Choice on={clocks} onClick={() => setClocks(!clocks)}>
            Leave room for the clocks
          </Choice>
        </div>
      </main>
    </div>
  );
}
