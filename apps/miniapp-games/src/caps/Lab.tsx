// Only reachable in a Vite development build. No API calls, game writes or bot opponent.
import { useEffect, useReducer, useRef, useState } from 'react';
import {
  DEFAULTS,
  applyMove,
  initialState,
  outcome,
  type Move,
  type Tuning,
} from '@xesmona/games/caps';
import { checkReferences } from '@xesmona/games/caps/reference';
import { open, playback, type Snapshot } from './playback';
import { DEFAULT_PULL, DEFAULT_TOUCH, type Zoom } from './aim';
import { MatchPitch, kickoffHint } from './CapsScreen';
import { colours } from './Pitch';
import { tap } from '../telegram';

function start(tuning: Tuning): Snapshot {
  return {
    id: 'lab',
    gameType: 'caps',
    round: 0,
    version: 0,
    mode: 'pvp',
    result: null,
    status: 'playing',
    clock: null,
    botLevel: null,
    players: [],
    you: 0,
    winnerSeat: null,
    state: initialState(0, tuning),
  };
}
const settings = [
  ['speed', 'Shot speed', 10, 35, 1],
  ['friction', 'Friction', 0.002, 0.02, 0.001],
  ['bounce', 'Bounce', 0.3, 1, 0.05],
  ['ballMass', 'Ball mass', 0.3, 1, 0.05],
  ['forwardY', 'Forward line', 550, 680, 5],
  ['pull', 'Full pull (px)', 32, 110, 1],
  ['touch', 'Pick radius (px)', 18, 36, 1],
] as const;
const defaults = { ...DEFAULTS, pull: DEFAULT_PULL, touch: DEFAULT_TOUCH };
const team = ['Blue', 'Orange'];
export default function Lab() {
  const [view, dispatch] = useReducer(playback, defaults, (settings) => open(start(settings)));
  const [tuning, setTuning] = useState(defaults);
  const [flipped, setFlipped] = useState(false);
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const [checks, setChecks] = useState<ReturnType<typeof checkReferences>>([]);
  const report = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (checks.length) report.current?.scrollIntoView({ block: 'nearest' });
  }, [checks]);
  const { shown, queue } = view;
  const { turn, score, shots } = shown.state;
  const result = outcome(shown.state);
  const busy = queue.length > 0;
  const status =
    result === 'draw'
      ? 'Draw'
      : result
        ? team[result.winner] + ' wins!'
        : busy
          ? 'Shot in play…'
          : team[turn] + (shown.state.isKickoff ? ' · ' + kickoffHint : ' to shoot');
  function shoot(move: Move) {
    const value = applyMove(shown.state, turn, move, tuning);
    if (value.ok) {
      tap();
      dispatch({
        type: 'confirmed',
        snapshot: { ...shown, version: shown.version + 1, state: value.state },
      });
    }
  }
  function reset(next = tuning) {
    dispatch({
      type: 'refresh',
      snapshot: { ...start(next), round: shown.round + 1, version: shown.version + 1 },
    });
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between gap-3 text-sm font-semibold">
        <span className="flex items-center gap-2">
          <i className="size-3 rounded-full" style={{ background: colours[0] }} />
          Blue
        </span>
        <span className="text-xl tabular-nums">
          {score[0]} – {score[1]}
        </span>
        <span className="flex items-center gap-2">
          Orange
          <i className="size-3 rounded-full" style={{ background: colours[1] }} />
        </span>
      </header>
      {/* Edge to edge and about as tall as in the match screen, so the edge zoom behaves alike. */}
      <div className="-mx-4 flex h-[74dvh] flex-col">
        <MatchPitch
          view={view}
          dispatch={dispatch}
          flipped={flipped}
          play={busy || result ? undefined : shoot}
          tuning={tuning}
          pull={tuning.pull}
          touch={tuning.touch}
          onZoom={setZoom}
        />
      </div>
      <div className="flex justify-between gap-2 text-sm">
        <strong aria-live="polite">{status}</strong>
        <span className="text-tg-hint tabular-nums">
          {zoom && `zoom ${zoom.scale.toFixed(2)} · `}
          {shots} / 60 shots
        </span>
      </div>
      <p className="text-tg-hint text-xs">
        Pull back a cap and release. Return to the cap to cancel.
      </p>
      <div className="flex gap-2 text-sm font-medium">
        <button
          className="flex-1 rounded-xl bg-tg-surface py-2.5"
          onClick={() => setFlipped(!flipped)}
          disabled={busy}
        >
          Flip pitch
        </button>
        <button className="flex-1 rounded-xl bg-tg-surface py-2.5" onClick={() => reset()}>
          New match
        </button>
      </div>
      <details className="rounded-2xl bg-tg-surface p-3 text-sm">
        <summary className="font-semibold">Cap Football · Development</summary>
        <fieldset disabled={busy}>
          {settings.map(([key, label, min, max, step]) => (
            <label key={key} className="mt-3 flex flex-wrap items-center justify-between gap-1">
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
                  const next = { ...tuning, [key]: Number(e.target.value) };
                  setTuning(next);
                  if (key === 'forwardY') reset(next);
                }}
              />
            </label>
          ))}
          <button
            className="mt-3 rounded-xl bg-tg-surface px-3 py-2"
            onClick={() => {
              setTuning(defaults);
              reset(defaults);
            }}
          >
            Restore defaults
          </button>
        </fieldset>
      </details>
      <button
        className="rounded-xl bg-tg-button py-2.5 text-sm font-semibold text-tg-button-text"
        onClick={() => setChecks(checkReferences())}
      >
        Check reference shots
      </button>
      {checks.length > 0 && (
        <div ref={report} className="scroll-mb-4 text-sm" role="status">
          <strong>
            {checks.filter((x) => x.ok).length} / {checks.length} match Node
          </strong>
          {checks.map((x) => (
            <div key={x.name} className="mt-1 flex justify-between tabular-nums">
              <span>
                {x.ok ? '✓' : 'Mismatch'} {x.name}
              </span>
              <span>
                {x.steps} steps {x.goalStep !== null ? '· goal ' + x.goalStep : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
