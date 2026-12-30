// Only reachable in a Vite development build, at `?golfLab=1`: Cap Golf on one device, for two
// people or against the bot, to try it and to tune it (docs/games/cap-golf.md). No server.
import { BOT_LEVELS, BOT_LEVEL_NAMES, other, type BotLevel, type Seat } from '@xesmona/games';
import {
  DEFAULTS,
  HOLES,
  SHOT_LIMIT,
  applyMove,
  ballOf,
  capGolf,
  holeOf,
  initialState,
  isHoled,
  isLastReply,
  outcome,
  shotsOf,
  simulate,
  type Hole,
  type Move,
  type PlayedShot,
  type State,
  type Tuning,
} from '@xesmona/games/cap-golf';
import { useCallback, useEffect, useState } from 'react';
import { colours } from '../slingshot/Token';
import { feel, tap } from '../telegram';
import { CURVE } from './aim';
import { initialSkins, type Skins } from './ball';
import { Course } from './Course';
import { Ground, VIEW } from './Ground';
import { ShotReplay } from './ShotReplay';

const names = ['Blue', 'Orange'] as const;
const seats = [0, 1] as const;
const settings = [
  ['speed', 'Strongest shot', 6, 21, 0.5],
  ['cup', 'Size of the hole', 24, 60, 2],
  ['catchSpeed', 'Speed the hole catches', 1, 14, 0.5],
  ['ballMass', 'Weight of the ball', 0.2, 1.5, 0.1],
  ['ballFriction', 'Friction of the ball', 0.002, 0.02, 0.001],
  ['ballBrake', 'Brake of the ball', 0.01, 0.1, 0.005],
  ['ballBounce', 'Bounce of the ball', 0.2, 1, 0.05],
  ['sand', 'Friction on sand', 0.007, 0.1, 0.001],
] as const;

interface Result {
  hole: number;
  starter: Seat;
  winner: Seat | null;
  shots: number;
  /** Shots that moved the other player's ball. */
  hits: number;
  /** Nobody holed: it was decided by distance. */
  byDistance: boolean;
  minutes: number;
}
const minutesNow = () => Date.now() / 60_000;
const hitsRival = (hole: Hole, shot: PlayedShot, tuning: Tuning) =>
  simulate(hole, shot.before, shot, tuning).touched[ballOf(other(shot.seat))]!;

export default function Lab() {
  const [tuning, setTuning] = useState<Tuning>(DEFAULTS);
  const [curve, setCurve] = useState(CURVE);
  // Every state of the match, to take a shot back.
  const [states, setStates] = useState<State[]>(() => [initialState(0)]);
  const [skins, setSkins] = useState(initialSkins);
  const [playing, setPlaying] = useState(false);
  /** Who plays Orange: the bot at this level, or a person. */
  const [level, setLevel] = useState<BotLevel | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [allResults, setResults] = useState<Result[]>([]);
  const state = states.at(-1)!;
  const hole = holeOf(state);
  // Each hole has a count of its own.
  const results = allResults.filter((r) => r.hole === state.hole);
  // While a shot plays, the counters still show the board before it.
  const shown = playing ? states.at(-2)! : state;
  const result = playing ? null : outcome(state);
  const botsTurn = level !== null && !playing && !result && state.turn === 1;

  function restart(seat: Seat, at = state.hole) {
    setStates([initialState(seat, at)]);
    setSkins(initialSkins);
    setPlaying(false);
  }
  function shoot(move: Move) {
    const next = applyMove(state, state.turn, move, tuning);
    if (!next.ok) return;
    if (!botsTurn) tap();
    if (states.length === 1) setStartedAt(minutesNow());
    setStates([...states, next.state]);
    setPlaying(true);
  }
  useEffect(() => {
    if (!botsTurn) return;
    // After the paint, so the board at rest shows while the bot thinks.
    const id = setTimeout(() => shoot(capGolf.chooseMove(state, 1, level)));
    return () => clearTimeout(id);
  });
  function undo() {
    const left = states.slice(0, -1);
    // Against the bot, back to the person's last turn.
    while (level && left.length > 1 && left.at(-1)!.turn === 1) left.pop();
    setStates(left);
  }
  const done = useCallback((left: Skins) => {
    setSkins(left);
    setPlaying(false);
  }, []);
  const onHoled = useCallback(() => feel({ kind: 'moment', strength: 'heavy' }), []);
  function nextMatch() {
    if (!result) return;
    setResults([
      ...allResults,
      {
        hole: state.hole,
        starter: state.starting,
        winner: result === 'draw' ? null : result.winner,
        shots: state.shots,
        hits: states.slice(1).filter((s) => hitsRival(hole, s.last!, tuning)).length,
        byDistance: !isHoled(state, 0) && !isHoled(state, 1),
        minutes: minutesNow() - startedAt,
      },
    ]);
    restart(other(state.starting));
  }

  const byDistance = result && !isHoled(state, 0) && !isHoled(state, 1);
  const status = result
    ? result === 'draw'
      ? 'Draw!'
      : `${names[result.winner]} wins${byDistance ? ': nearest ball' : '!'}`
    : playing
      ? 'Shot in play…'
      : isLastReply(state)
        ? `${names[state.turn]}: last shot, to draw`
        : `${names[state.turn]} to shoot`;
  const won = (seat: Seat) => results.filter((r) => r.winner === seat).length;
  const mean = (of: (r: Result) => number) =>
    (results.reduce((sum, r) => sum + of(r), 0) / results.length).toFixed(1);
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 pb-6">
      <section className="flex h-dvh flex-col">
        <header className="flex items-center justify-between p-3 font-semibold">
          {seats.map((seat) => (
            <span key={seat} style={{ color: colours[seat] }} data-score={seat}>
              {names[seat]} · {shotsOf(shown, seat)}
              <span className="text-tg-hint font-normal"> of {SHOT_LIMIT} shots</span>
            </span>
          ))}
        </header>
        {playing ? (
          <ShotReplay
            hole={hole}
            key={state.shots}
            shot={state.last!}
            tuning={tuning}
            start={skins}
            bot={level !== null && state.last!.seat === 1}
            onHoled={onHoled}
            onDone={done}
          />
        ) : (
          <Course
            hole={hole}
            pieces={state.pieces}
            skins={skins}
            cup={tuning.cup}
            curve={curve}
            player={result || botsTurn ? null : state.turn}
            onShoot={result || botsTurn ? undefined : shoot}
          />
        )}
        <footer className="flex min-h-16 items-center justify-between gap-3 p-3 text-sm">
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
            <span className="text-tg-hint">Hit your ball into the hole</span>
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
            onClick={() => restart(state.starting)}
          >
            Restart
          </button>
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
        <div className="grid grid-cols-3 gap-2 text-center text-xs" role="group" aria-label="Hole">
          {HOLES.map((option, i) => (
            <button
              key={option.name}
              type="button"
              aria-pressed={i === state.hole}
              className={`rounded-xl p-2 ${i === state.hole ? 'bg-tg-button text-tg-button-text' : 'bg-tg-surface'}`}
              onClick={() => restart(state.starting, i)}
            >
              <svg
                viewBox={`${VIEW.left} ${VIEW.top} ${VIEW.width} ${VIEW.height}`}
                className="mb-1 w-full"
                aria-hidden
              >
                <Ground hole={option} cup={tuning.cup} />
              </svg>
              {option.name}
            </button>
          ))}
        </div>
        <section className="rounded-2xl bg-tg-surface p-3">
          <h2 className="flex justify-between font-semibold">
            {hole.name}: {results.length} {results.length === 1 ? 'match' : 'matches'}
            <button
              type="button"
              className="text-xs underline"
              onClick={() => setResults(allResults.filter((r) => r.hole !== state.hole))}
            >
              Clear
            </button>
          </h2>
          {results.length > 0 && (
            <p className="text-tg-hint tabular-nums">
              Blue {won(0)} · Orange {won(1)} · draws{' '}
              {results.filter((r) => r.winner === null).length} · by distance{' '}
              {results.filter((r) => r.byDistance).length}
              <br />
              The starter won {results.filter((r) => r.winner === r.starter).length} ·{' '}
              {mean((r) => r.shots)} shots and {mean((r) => r.minutes)} minutes on average
              <br />
              {mean((r) => r.hits)} shots a match hit the other ball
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
                setCurve(CURVE);
                restart(state.starting);
              }}
            >
              Restore defaults
            </button>
          </h2>
          <label className="mt-3 flex flex-wrap justify-between">
            Curve of the pull
            <span className="tabular-nums">{curve}</span>
            <input
              className="w-full"
              type="range"
              min={1}
              max={2}
              step={0.1}
              value={curve}
              onChange={(e) => setCurve(Number(e.target.value))}
            />
          </label>
          <p className="text-tg-hint text-xs">
            Higher: finer soft shots, and the same strongest one. The rest restarts the match. The
            bot always plans with the default numbers.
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
                  restart(state.starting);
                }}
              />
            </label>
          ))}
        </section>
      </fieldset>
    </main>
  );
}
