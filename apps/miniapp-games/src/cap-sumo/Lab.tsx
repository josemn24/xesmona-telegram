// Only reachable in a Vite development build, at `?sumoLab=1`: Cap Sumo on one device, for two people
// or against the bot, to find out if it is fun and to tune it (docs/plans/cap-sumo.md). No server.
import { BOT_LEVELS, BOT_LEVEL_NAMES, other, type BotLevel, type Seat } from '@xesmona/games';
import {
  DEFAULTS,
  SHOT_LIMIT,
  START,
  applyMove,
  capSumo,
  capsLeft,
  initialState,
  outcome,
  type Move,
  type Point,
  type State,
  type Tuning,
} from '@xesmona/games/cap-sumo';
import { useCallback, useEffect, useState } from 'react';
import { colours } from '../slingshot/Token';
import { tap } from '../telegram';
import { edgeAt, isSoon, shrinkText } from './edge';
import { Platform } from './Platform';
import { ShotReplay } from './ShotReplay';

const names = ['Blue', 'Orange'] as const;
const points = (...all: [number, number][]): Point[] => all.map(([x, y]) => ({ x, y }));
const starts: Record<string, readonly Readonly<Point>[]> = {
  Diamond: START,
  Arc: points([130, 400], [235, 470], [365, 470], [470, 400]),
  Line: points([165, 430], [255, 430], [345, 430], [435, 430]),
  Near: points([150, 380], [250, 380], [350, 380], [450, 380]),
};
const settings = [
  ['speed', 'Strongest shot', 4, 21, 0.5],
  ['bounce', 'Bounce between caps', 0.2, 1, 0.05],
  ['friction', 'Friction', 0.002, 0.02, 0.001],
  ['shrinkEvery', 'Shots between shrinks', 2, 12, 1],
  ['shrinkBy', 'Shrinks by', 0, 100, 5],
  ['minRadius', 'Smallest radius', 60, 300, 10],
] as const;

interface Result {
  starter: Seat;
  winner: Seat | null;
  shots: number;
}

export default function Lab() {
  const [tuning, setTuning] = useState<Tuning>(DEFAULTS);
  const [start, setStart] = useState('Diamond');
  const [starter, setStarter] = useState<Seat>(0);
  // Every state of the match, to take a shot back.
  const [states, setStates] = useState<State[]>(() => [initialState(0)]);
  const [playing, setPlaying] = useState(false);
  /** Who plays Orange: the bot at this level, or a person. */
  const [level, setLevel] = useState<BotLevel | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const state = states.at(-1)!;
  // While a shot plays, the counters still show the board before it.
  const shown = playing ? states.at(-2)! : state;
  const result = playing ? null : outcome(state);
  const edge = edgeAt(shown.shots, tuning);
  const botsTurn = level !== null && !playing && !result && state.turn === 1;

  function restart(seat: Seat, layout = start) {
    setStarter(seat);
    setStart(layout);
    setStates([initialState(seat, undefined, starts[layout])]);
    setPlaying(false);
  }
  function shoot(move: Move) {
    const next = applyMove(state, state.turn, move, tuning);
    if (!next.ok) return;
    if (!botsTurn) tap();
    setStates([...states, next.state]);
    setPlaying(true);
  }
  const done = useCallback(() => setPlaying(false), []);
  useEffect(() => {
    if (!botsTurn) return;
    // After the paint, so the board at rest shows while Hard thinks.
    const id = setTimeout(() => shoot(capSumo.chooseMove(state, 1, level)));
    return () => clearTimeout(id);
  });
  function undo() {
    const left = states.slice(0, -1);
    // Against the bot, back to the person's last turn.
    while (level && left.length > 1 && left.at(-1)!.turn === 1) left.pop();
    setStates(left);
  }
  function nextMatch() {
    if (!result) return;
    const winner = result === 'draw' ? null : result.winner;
    setResults([...results, { starter, winner, shots: state.shots }]);
    // Here the person always starts against the bot; in a match they take turns (ADR 0005).
    restart(level ? 0 : other(starter));
  }

  const status = result
    ? result === 'draw'
      ? 'Draw!'
      : `${names[result.winner]} wins!`
    : playing
      ? 'Shot in play…'
      : `${names[state.turn]} to shoot`;
  const won = (seat: Seat) => results.filter((r) => r.winner === seat).length;
  const mean = results.reduce((sum, r) => sum + r.shots, 0) / results.length;
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 pb-6">
      <section className="flex h-dvh flex-col">
        <header className="flex items-center justify-between p-3 font-semibold">
          {([0, 1] as const).map((seat) => (
            <span key={seat} style={{ color: colours[seat] }} data-left={seat}>
              {names[seat]} · {capsLeft(shown.caps, seat)}
            </span>
          ))}
        </header>
        {playing ? (
          <ShotReplay
            key={state.shots}
            last={state.last!}
            shots={shown.shots}
            tuning={tuning}
            bot={level !== null && state.last!.seat === 1}
            onDone={done}
          />
        ) : (
          <Platform
            caps={state.caps}
            radius={edge.radius}
            next={edge.next}
            soon={isSoon(edge)}
            player={result || botsTurn ? null : state.turn}
            onShoot={result || botsTurn ? undefined : shoot}
          />
        )}
        <footer className="flex min-h-14 items-center justify-between gap-3 p-3 text-sm">
          <strong aria-live="polite">{status}</strong>
          {result ? (
            <button
              type="button"
              className="rounded-xl bg-tg-button px-3 py-2 text-tg-button-text"
              onClick={nextMatch}
            >
              Next match
            </button>
          ) : (
            <span className="text-tg-hint tabular-nums">
              {edge.until !== null && `${shrinkText(edge)} · `}
              {SHOT_LIMIT - shown.shots} left
            </span>
          )}
        </footer>
      </section>
      <fieldset disabled={playing} className="flex flex-col gap-3 px-3 text-sm">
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
            aria-label="Start"
            className="flex-1 rounded-xl bg-tg-surface p-2"
            value={start}
            onChange={(e) => restart(starter, e.target.value)}
          >
            {Object.keys(starts).map((name) => (
              <option key={name}>{name}</option>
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
              {mean.toFixed(1)} shots on average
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
