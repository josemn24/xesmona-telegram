// Only reachable in a Vite development build, at `?golfLab=1`: Cap Golf for two people on one
// device, or against the bot, to find out if it is fun and to tune it (docs/plans/cap-golf.md). No
// server.
import { BOT_LEVELS, BOT_LEVEL_NAMES, other, type BotLevel, type Seat } from '@xesmona/games';
import {
  DEFAULTS,
  HOLES,
  SHOT_LIMIT,
  applyMove,
  capGolf,
  initialState,
  outcome,
  starterOf,
  totalOf,
  type Move,
  type State,
  type Tuning,
} from '@xesmona/games/cap-golf';
import { useCallback, useEffect, useState } from 'react';
import { colours } from '../slingshot/Token';
import { tap } from '../telegram';
import { Course } from './Course';
import { ShotReplay } from './ShotReplay';

const names = ['Blue', 'Orange'] as const;
const seats = [0, 1] as const;
const settings = [
  ['speed', 'Strongest shot', 7, 21, 0.5],
  ['catchSpeed', 'Speed the hole catches', 1, 14, 0.5],
  ['cup', 'Size of the hole', 24, 60, 2],
  ['sand', 'Friction on sand', 0.007, 0.1, 0.001],
  ['friction', 'Friction on grass', 0.002, 0.02, 0.001],
  ['bounce', 'Bounce between caps', 0.2, 1, 0.05],
  ['wallBounce', 'Bounce off walls', 0.2, 1, 0.05],
] as const;

interface Result {
  starter: Seat;
  winner: Seat | null;
  shots: number;
  /** Shots that moved the other player's cap. */
  hits: number;
  minutes: number;
}
const start = (seat: Seat, hole: number): State => ({
  ...initialState(seat),
  hole,
  turn: starterOf(hole, seat),
});
/** Whether the shot from `before` moved the other cap, or sent it into the hole. */
function moved(before: State, after: State) {
  const seat = other(before.turn);
  const from = before.caps[seat],
    to = after.caps[seat];
  return from !== null && (from.x !== to?.x || from.y !== to.y);
}

const minutesNow = () => Date.now() / 60_000;

export default function Lab() {
  const [tuning, setTuning] = useState<Tuning>(DEFAULTS);
  const [from, setFrom] = useState(0);
  const [starter, setStarter] = useState<Seat>(0);
  // Every state of the match, to take a shot back.
  const [states, setStates] = useState<State[]>(() => [start(0, 0)]);
  const [phase, setPhase] = useState<'aim' | 'shot' | 'holeEnd'>('aim');
  /** Who plays Orange: the bot at this level, or a person. */
  const [level, setLevel] = useState<BotLevel | null>(null);
  /** When the first shot left, in minutes. */
  const [startedAt, setStartedAt] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const state = states.at(-1)!;
  const last = state.recent.at(-1);
  // The hole on screen: while the last shot plays, and until both have seen how it ended.
  const hole = phase === 'aim' || !last ? state.hole : last.hole;
  // While a shot plays, the counters still show the board before it.
  const shown = phase === 'shot' ? states.at(-2)! : state;
  const result = phase === 'aim' ? outcome(state) : null;
  const botsTurn = level !== null && phase === 'aim' && !result && state.turn === 1;

  function restart(seat: Seat, first = from) {
    setStarter(seat);
    setFrom(first);
    setStates([start(seat, first)]);
    setPhase('aim');
  }
  function shoot(move: Move) {
    const next = applyMove(state, state.turn, move, tuning);
    if (!next.ok) return;
    if (!botsTurn) tap();
    if (states.length === 1) setStartedAt(minutesNow());
    setStates([...states, next.state]);
    setPhase('shot');
  }
  const holeEnded = last !== undefined && last.hole !== state.hole;
  const done = useCallback(() => setPhase(holeEnded ? 'holeEnd' : 'aim'), [holeEnded]);
  useEffect(() => {
    if (!botsTurn) return;
    // After the paint, so the board at rest shows while Hard thinks.
    const id = setTimeout(() => shoot(capGolf.chooseMove(state, 1, level)));
    return () => clearTimeout(id);
  });
  function undo() {
    const left = states.slice(0, -1);
    // Against the bot, back to the person's last turn.
    while (level && left.length > 1 && left.at(-1)!.turn === 1) left.pop();
    setStates(left);
    setPhase('aim');
  }
  function nextMatch() {
    if (!result) return;
    setResults([
      ...results,
      {
        starter,
        winner: result === 'draw' ? null : result.winner,
        shots: state.shots,
        hits: states.slice(1).filter((s, i) => moved(states[i]!, s)).length,
        minutes: minutesNow() - startedAt,
      },
    ]);
    restart(other(starter));
  }

  const status = result
    ? result === 'draw'
      ? 'Draw!'
      : `${names[result.winner]} wins!`
    : phase === 'shot'
      ? 'Shot in play…'
      : phase === 'holeEnd'
        ? `Hole ${hole + 1} finished`
        : `${names[state.turn]} to shoot${state.finished[other(state.turn)] ? ' alone' : ''}`;
  const won = (seat: Seat) => results.filter((r) => r.winner === seat).length;
  const mean = (of: (r: Result) => number) =>
    (results.reduce((sum, r) => sum + of(r), 0) / results.length).toFixed(1);
  const action = result
    ? { label: 'Next match', run: nextMatch }
    : phase === 'holeEnd'
      ? { label: 'Next hole', run: () => setPhase('aim') }
      : null;
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 pb-6">
      <section className="flex h-dvh flex-col">
        <header className="flex items-center justify-between p-3 font-semibold">
          {seats.map((seat) => (
            <span key={seat} style={{ color: colours[seat] }} data-score={seat}>
              {names[seat]} · {shown.strokes[seat][hole]}
              <span className="text-tg-hint font-normal"> ({totalOf(shown, seat)} in all)</span>
            </span>
          ))}
        </header>
        {phase === 'shot' ? (
          <ShotReplay
            key={state.shots}
            shot={last!}
            tuning={tuning}
            bot={level !== null && last!.seat === 1}
            onDone={done}
          />
        ) : (
          <Course
            hole={HOLES[hole]!}
            cup={tuning.cup}
            caps={state.caps}
            player={action || botsTurn ? null : state.turn}
            onShoot={action || botsTurn ? undefined : shoot}
          />
        )}
        <footer className="flex min-h-16 items-center justify-between gap-3 p-3 text-sm">
          <strong aria-live="polite">{status}</strong>
          {action ? (
            <button
              type="button"
              className="rounded-xl bg-tg-button px-3 py-2 text-tg-button-text"
              onClick={action.run}
            >
              {action.label}
            </button>
          ) : (
            <span className="text-tg-hint tabular-nums">
              Hole {hole + 1} of {HOLES.length} · at most {SHOT_LIMIT} shots
            </span>
          )}
        </footer>
      </section>
      <fieldset disabled={phase === 'shot'} className="flex flex-col gap-3 px-3 text-sm">
        <div className="flex gap-2">
          <button
            type="button"
            className="flex-1 rounded-xl bg-tg-surface py-2 disabled:opacity-50"
            disabled={states.length < 2}
            onClick={undo}
          >
            Undo shot
          </button>
          <button
            type="button"
            className="flex-1 rounded-xl bg-tg-surface py-2"
            onClick={() => restart(starter)}
          >
            Restart
          </button>
          <select
            aria-label="First hole"
            className="flex-1 rounded-xl bg-tg-surface p-2"
            value={from}
            onChange={(e) => restart(starter, Number(e.target.value))}
          >
            {HOLES.map((_, i) => (
              <option key={i} value={i}>
                From hole {i + 1}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center justify-between gap-3">
          Orange
          <select
            className="flex-1 rounded-xl bg-tg-surface p-2"
            value={level ?? ''}
            onChange={(e) => {
              setLevel(BOT_LEVELS.find((l) => l === e.target.value) ?? null);
              setResults([]);
              restart(0);
            }}
          >
            <option value="">A person</option>
            {BOT_LEVELS.map((l) => (
              <option key={l} value={l}>
                Bot, {BOT_LEVEL_NAMES[l]}
              </option>
            ))}
          </select>
        </label>
        <section className="rounded-2xl bg-tg-surface p-3">
          <h2 className="flex justify-between font-semibold">
            Matches: {results.length}
            <button type="button" className="text-xs underline" onClick={() => setResults([])}>
              Clear
            </button>
          </h2>
          {results.length > 0 && (
            <p className="text-tg-hint tabular-nums">
              Blue {won(0)} · Orange {won(1)} · draws{' '}
              {results.filter((r) => r.winner === null).length}
              <br />
              The starter won {results.filter((r) => r.winner === r.starter).length} ·{' '}
              {mean((r) => r.shots)} shots and {mean((r) => r.minutes)} minutes on average
              <br />
              {mean((r) => r.hits)} shots a match moved the other cap
            </p>
          )}
        </section>
        <section className="rounded-2xl bg-tg-surface p-3">
          <h2 className="flex justify-between font-semibold">
            Tuning
            <button
              type="button"
              className="text-xs underline"
              onClick={() => {
                setTuning(DEFAULTS);
                restart(starter);
              }}
            >
              Restore defaults
            </button>
          </h2>
          <p className="text-tg-hint text-xs">
            A change restarts the match. The bot always plans with the default numbers.
          </p>
          {settings.map(([key, label, min, max, step]) => (
            <label key={key} className="mt-3 flex flex-wrap justify-between">
              {label}
              <span className="tabular-nums">{tuning[key]}</span>
              <input
                className="w-full"
                type="range"
                min={min}
                max={max}
                step={step}
                value={tuning[key]}
                onChange={(e) => {
                  setTuning({ ...tuning, [key]: Number(e.target.value) });
                  restart(starter);
                }}
              />
            </label>
          ))}
        </section>
      </fieldset>
    </main>
  );
}
