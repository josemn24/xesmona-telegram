// Only reachable in a Vite development build, at `?fiveLab=1`: the board of Five in a row for two
// people on one device or against the bot, and a test of how well a finger finds a cell
// (docs/plans/five-in-a-row.md). No server.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { BOT_LEVELS, BOT_LEVEL_NAMES, other, type BotLevel, type Seat } from '@xesmona/games';
import {
  SIZE,
  applyMove,
  blackSeat,
  chooseMove,
  legalMoves,
  outcome,
  seatOf,
  type State,
} from '@xesmona/games/five-in-a-row';
import { feel, rejected, tap } from '../telegram';
import { Board } from './Board';
import { SAMPLES } from './samples';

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
    ...(compact && { '--five-height': COMPACT }),
  } as CSSProperties;
};

const COLORS = ['Black', 'White'] as const;

/** Milliseconds, to time the test. Only called on a press. */
const clock = () => performance.now();

/** The test: place a stone on each mark. */
interface Trial {
  target: number;
  shownAt: number;
  /** Whether this mark's first press was already on another cell. */
  corrected: boolean;
  pressed: boolean;
  placed: number;
  wrong: number;
  corrections: number;
  ms: number;
}

/** A free cell for the next mark, never the same twice in a row. */
function pickTarget(state: State, not?: number): number {
  const free = legalMoves(state).filter((cell) => cell !== not);
  return free[Math.floor(Math.random() * free.length)]!;
}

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

export default function Lab() {
  const [index, setIndex] = useState(0);
  // Every state of the game, to take a move back.
  const [states, setStates] = useState<State[]>([SAMPLES[0]!.state]);
  const [aim, setAim] = useState<number | null>(null);
  const [trial, setTrial] = useState<Trial | null>(null);
  /** Who the person plays against: a level of the bot, or someone on the same device. */
  const [level, setLevel] = useState<BotLevel | null>(null);
  const [botStarts, setBotStarts] = useState(false);
  const [theme, setTheme] = useState<Theme>('Dark');
  const [compact, setCompact] = useState(false);
  const [clocks, setClocks] = useState(false);
  const [side, setSide] = useState(0);
  const holder = useRef<HTMLDivElement>(null);

  const sample = SAMPLES[index]!;
  const state = states.at(-1)!;
  const result = outcome(state);
  const botSeat: Seat = botStarts ? blackSeat(state) : other(blackSeat(state));
  const botsTurn = level !== null && !trial && !result && state.turn === botSeat;
  const colorOf = (seat: Seat) => COLORS[seat === blackSeat(state) ? 0 : 1];

  useLayoutEffect(() => {
    const board = holder.current?.querySelector('svg');
    if (!board) return;
    const observer = new ResizeObserver(() => setSide(board.getBoundingClientRect().width / SIZE));
    observer.observe(board);
    return () => observer.disconnect();
  }, []);

  function play(cell: number) {
    const next = applyMove(state, state.turn, cell);
    if (!next.ok) return rejected();
    setStates([...states, next.state]);
    const over = outcome(next.state);
    if (!over) return;
    const lost = over !== 'draw' && level !== null && over.winner === botSeat;
    feel({ kind: 'gameOver', result: over === 'draw' ? 'draw' : lost ? 'lost' : 'won' });
  }

  useEffect(() => {
    if (!botsTurn) return;
    // After the paint, so the person's stone shows while the bot thinks.
    const id = setTimeout(() => play(chooseMove(state, state.turn, level)), 250);
    return () => clearTimeout(id);
  });

  function undo() {
    if (trial || states.length === 1) return;
    const left = states.slice(0, -1);
    // Against the bot, back to the person's last turn.
    while (level && left.length > 1 && left.at(-1)!.turn === botSeat) left.pop();
    setStates(left);
    setAim(null);
  }

  function open(i: number) {
    setIndex(i);
    setStates([SAMPLES[i]!.state]);
    setAim(null);
    setTrial(null);
  }

  function aimAt(cell: number | null) {
    setAim(cell);
    if (cell !== null && trial && !trial.pressed) {
      setTrial({ ...trial, pressed: true, corrected: cell !== trial.target });
    }
  }

  function place(cell: number) {
    if (!applyMove(state, state.turn, cell).ok) return rejected();
    tap();
    setAim(null);
    if (trial) {
      const hit = cell === trial.target;
      const now = clock();
      return setTrial({
        target: pickTarget(state, trial.target),
        shownAt: now,
        corrected: false,
        pressed: false,
        placed: trial.placed + 1,
        wrong: trial.wrong + (hit ? 0 : 1),
        corrections: trial.corrections + (hit && trial.corrected ? 1 : 0),
        ms: trial.ms + now - trial.shownAt,
      });
    }
    play(cell);
  }

  function startTrial() {
    const crowded = SAMPLES.findIndex(({ name }) => name === 'Crowded');
    open(crowded);
    setTrial({
      target: pickTarget(SAMPLES[crowded]!.state),
      shownAt: clock(),
      corrected: false,
      pressed: false,
      placed: 0,
      wrong: 0,
      corrections: 0,
      ms: 0,
    });
  }

  const status = trial
    ? 'Place a stone on the blue ring'
    : result === 'draw'
      ? 'Draw: the board is full'
      : result
        ? `${colorOf(result.winner)} wins!`
        : `${colorOf(state.turn)} to play${botsTurn ? ' (bot)' : ''}`;
  const average = trial && trial.placed > 0 ? (trial.ms / trial.placed / 1000).toFixed(1) : '–';

  return (
    <div className="bg-tg-bg text-tg-text min-h-dvh" style={styleOf(theme, compact)}>
      <main className="mx-auto flex max-w-md flex-col gap-3 p-4 text-sm">
        <header className="flex justify-between">
          <strong>{trial ? 'Aim test' : sample.name}</strong>
          <span className="text-tg-hint tabular-nums">{side.toFixed(0)} px a cell</span>
        </header>
        <div ref={holder}>
          <Board
            stones={state.stones.map((cell, i) => ({ cell, seat: seatOf(state, i) }))}
            black={blackSeat(state)}
            player={result || botsTurn ? null : state.turn}
            aim={aim === null ? null : { cell: aim, legal: !state.stones.includes(aim) }}
            onAim={aimAt}
            onPlay={place}
            line={(result !== 'draw' && result?.line) || null}
            target={trial?.target ?? null}
            clocks={clocks}
          />
        </div>
        <p className="text-center text-lg font-semibold" aria-live="polite">
          {status}
        </p>
        <p className="text-tg-hint text-center tabular-nums" aria-label="Result">
          {trial
            ? `${trial.placed} placed · ${trial.wrong} wrong · ${trial.corrections} corrected by sliding · ${average} s each`
            : sample.hint}
        </p>
        <div className="flex gap-2">
          <Choice on={trial !== null} onClick={startTrial}>
            {trial ? 'Restart the aim test' : 'Aim test'}
          </Choice>
          <Choice on={false} onClick={undo}>
            Undo
          </Choice>
        </div>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Position">
          {SAMPLES.map(({ name }, i) => (
            <Choice key={name} on={!trial && i === index} onClick={() => open(i)}>
              {name}
            </Choice>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Play against">
          <Choice on={level === null} onClick={() => setLevel(null)}>
            Person
          </Choice>
          {BOT_LEVELS.map((name) => (
            <Choice key={name} on={name === level} onClick={() => setLevel(name)}>
              {BOT_LEVEL_NAMES[name]}
            </Choice>
          ))}
        </div>
        {level && (
          <div className="flex gap-2" role="group" aria-label="Who starts">
            <Choice on={!botStarts} onClick={() => setBotStarts(false)}>
              You start
            </Choice>
            <Choice on={botStarts} onClick={() => setBotStarts(true)}>
              Bot starts
            </Choice>
          </div>
        )}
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
