// Only reachable in a Vite development build, at `?ballGolfLab=1`: golf with a cap and a ball each,
// for two people on one device, to find out if it is fun (docs/plans/cap-golf-ball.md). No server.
import { other, type Seat } from '@xesmona/games';
import {
  DEFAULTS,
  HOLE,
  SHOT_LIMIT,
  applyMove,
  ballOf,
  initialState,
  isHoled,
  isLastReply,
  outcome,
  simulate,
  type PlayedShot,
  type State,
  type Tuning,
} from '@xesmona/games/ball-golf';
import type { Move } from '@xesmona/games/cap-golf';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { colours } from '../slingshot/Token';
import { feel, tap } from '../telegram';
import { initialSkins, type Skins } from './ball';
import { Board } from './Board';
import { replay, sample } from './replay';

const names = ['Blue', 'Orange'] as const;
const seats = [0, 1] as const;
const settings = [
  ['speed', 'Strongest shot', 6, 21, 0.5],
  ['cup', 'Size of the hole', 24, 60, 2],
  ['catchSpeed', 'Speed the hole catches', 1, 14, 0.5],
  ['ballMass', 'Weight of the ball', 0.2, 1.5, 0.1],
  ['ballFriction', 'Friction of the ball', 0.002, 0.02, 0.001],
  ['ballBounce', 'Bounce of the ball', 0.2, 1, 0.05],
  ['sand', 'Friction on sand', 0.007, 0.1, 0.001],
] as const;
/** Off, as in Cap Football: only the cap's own way shows. */
const PATH = 0;

interface Result {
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
const hitsRival = (shot: PlayedShot, tuning: Tuning) =>
  simulate(HOLE, shot.before, shot, tuning).touched[ballOf(other(shot.seat))]!;

/** Plays a shot. Mount it with a key of its own for each one. */
function ShotReplay({
  shot,
  tuning,
  start,
  onDone,
}: {
  shot: PlayedShot;
  tuning: Tuning;
  /** How the balls lie before it. */
  start: Skins;
  /** Told how it leaves them. */
  onDone: (skins: Skins) => void;
}) {
  const run = useMemo(() => replay(shot, tuning, start), [shot, tuning, start]);
  const [ms, setMs] = useState(0);
  const { pieces, skins, dropping, done } = sample(run, ms);
  const holed = run.drops.some((d) => d.into === 'hole' && ms >= d.at);
  useEffect(() => {
    const start = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      setMs(Math.max(0, now - start));
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [run]);
  useEffect(() => {
    if (holed) feel({ kind: 'moment', strength: 'heavy' });
  }, [holed]);
  useEffect(() => {
    if (done) onDone(skins);
  }, [done, onDone, skins]);
  return <Board pieces={pieces} skins={skins} cup={tuning.cup} dropping={dropping} />;
}

export default function Lab() {
  const [tuning, setTuning] = useState<Tuning>(DEFAULTS);
  const [path, setPath] = useState(PATH);
  // Every state of the match, to take a shot back.
  const [states, setStates] = useState<State[]>(() => [initialState(0)]);
  const [skins, setSkins] = useState(initialSkins);
  const [playing, setPlaying] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const state = states.at(-1)!;
  const result = playing ? null : outcome(state);
  const shotsOf = (seat: Seat) => states.slice(1).filter((s) => s.last!.seat === seat).length;

  function restart(seat: Seat) {
    setStates([initialState(seat)]);
    setPlaying(false);
  }
  function shoot(move: Move) {
    const next = applyMove(state, state.turn, move, tuning);
    if (!next.ok) return;
    tap();
    if (states.length === 1) setStartedAt(minutesNow());
    setStates([...states, next.state]);
    setPlaying(true);
  }
  const done = useCallback((left: Skins) => {
    setSkins(left);
    setPlaying(false);
  }, []);
  function nextMatch() {
    if (!result) return;
    setResults([
      ...results,
      {
        starter: state.starting,
        winner: result === 'draw' ? null : result.winner,
        shots: state.shots,
        hits: states.slice(1).filter((s) => hitsRival(s.last!, tuning)).length,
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
              {names[seat]} · {shotsOf(seat)}
              <span className="text-tg-hint font-normal"> of {SHOT_LIMIT} shots</span>
            </span>
          ))}
        </header>
        {playing ? (
          <ShotReplay
            key={state.shots}
            shot={state.last!}
            tuning={tuning}
            start={skins}
            onDone={done}
          />
        ) : (
          <Board
            pieces={state.pieces}
            skins={skins}
            cup={tuning.cup}
            path={path}
            player={result ? null : state.turn}
            onShoot={result ? undefined : shoot}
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
            onClick={() => setStates(states.slice(0, -1))}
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
                setPath(PATH);
                restart(state.starting);
              }}
            >
              Restore defaults
            </button>
          </h2>
          <p className="text-tg-hint text-xs">
            A change restarts the match, except the aiming line.
          </p>
          <label className="mt-3 flex flex-wrap justify-between">
            Aiming line of the ball
            <span className="tabular-nums">{path}</span>
            <input
              className="w-full"
              type="range"
              min={0}
              max={600}
              step={20}
              value={path}
              onChange={(e) => setPath(Number(e.target.value))}
            />
          </label>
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
