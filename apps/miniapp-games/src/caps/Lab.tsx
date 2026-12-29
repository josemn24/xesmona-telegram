// Only reachable in a Vite development build. No API calls, game writes or bot opponent. Each
// team's formation is chosen here, and the formation setup screen can be shown without a server.
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  DEFAULTS,
  HZ,
  simulate,
  DEFAULT_FORMATION,
  FORMATION_IDS,
  applyMove,
  initialState,
  outcome,
  timeout,
  type FormationId,
  type Move,
  type State,
  type Tuning,
} from '@xesmona/games/caps';
import { checkReferences } from '@xesmona/games/caps/reference';
import { open, playback, type Snapshot } from './playback';
import { DEFAULT_POWER, DEFAULT_TOUCH, type PowerSettings, type Zoom } from './aim';
import { aimError, guides, controls, drill, shooters, type GuideName } from './guideLab';
import { MatchPitch } from './CapsScreen';
import { FORMATION_TEXT } from './formations';
import { kickoffHint } from './phase';
import { colours } from '../slingshot/Token';
import { Setup } from './Setup';
import { profiles, profileNames, measure, type Profile } from './gameplayLab';
import { tap } from '../telegram';

type Formations = [FormationId, FormationId];
const BOTH_DEFAULT: Formations = [DEFAULT_FORMATION, DEFAULT_FORMATION];

/** A round placed as a real one is: the engine's setup, then each team's formation (ADR 0023). */
function placed(tuning: Tuning, [blue, orange]: Formations, seed?: number): State {
  let state = initialState(0, tuning, seed, true);
  for (const [seat, formation] of [
    [1, orange],
    [0, blue],
  ] as const) {
    const next = applyMove(state, seat, { formation }, tuning);
    if (!next.ok) throw new Error(next.reason);
    state = next.state;
  }
  return state;
}

function start(tuning: Tuning, formations: Formations = BOTH_DEFAULT): Snapshot {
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
    state: placed(tuning, formations),
  };
}
const settings = [
  ['speed', 'Shot speed', 10, 35, 1],
  ['friction', 'Cap friction', 0.002, 0.02, 0.001],
  ['ballFriction', 'Ball friction', 0.002, 0.02, 0.001],
  ['ballBrake', 'Ball braking', 0.01, 0.07, 0.001],
  ['ballEndBrake', 'Ball braking near rest', 0.005, 0.07, 0.001],
  ['bounce', 'Ball bounce & posts', 0.3, 1, 0.05],
  ['capWallBounce', 'Cap / wall', 0.3, 1, 0.05],
  ['capCapBounce', 'Cap / cap', 0.3, 1, 0.05],
  ['firstHitRetention', 'Cap speed retained after first hit', 0, 1, 0.05],
  ['exponent', 'Power exponent', 1, 2, 0.1],
  ['ballMass', 'Ball mass', 0.3, 1, 0.05],
  ['pull', 'Full pull (px)', 32, 110, 1],
  ['touch', 'Pick radius (px)', 18, 36, 1],
] as const;
const DEFAULT_PROFILE: Profile = 'Tactical';
const defaults = { ...DEFAULTS, ...profiles[DEFAULT_PROFILE], touch: DEFAULT_TOUCH };
const presets = {
  Original: { ...defaults, ballEndBrake: 0.045 },
  Soft: { ...defaults, ballBrake: 0.03, ballEndBrake: 0.03 },
  Rolling: defaults,
  'Rolling + Visual': defaults,
};
type Preset = keyof typeof presets;
const DEFAULT_PRESET: Preset = 'Rolling + Visual';
const team = ['Blue', 'Orange'];
const SETUP_VIEWS = ['choose', 'waiting', 'watching'] as const;
interface Trial {
  before: Snapshot;
  move: Move;
}

function GameplayComparison({
  trial,
  profile,
  tuning,
}: {
  trial: Trial;
  profile: Profile;
  tuning: typeof defaults;
}) {
  const {
    before: { state },
    move,
  } = trial;
  const rows = useMemo(
    () =>
      profileNames.map((name) => ({
        name,
        ...measure(state, move, { ...DEFAULTS, ...profiles[name] }),
      })),
    [state, move],
  );
  const stock = Object.entries({ ...DEFAULTS, ...profiles[profile] }).every(
    ([key, v]) => tuning[key as keyof typeof tuning] === v,
  );
  const current = stock ? rows.find((r) => r.name === profile)! : measure(state, move, tuning);
  return (
    <section className="rounded-2xl bg-tg-surface p-3 text-xs tabular-nums">
      <h2 className="mb-2 flex justify-between font-semibold text-sm">
        Same shot · {Math.round(Math.hypot(move.dx, move.dy) / 10)}% power{' '}
        <span>{stock ? profile : 'Custom'}</span>
      </h2>
      <table className="w-full text-right">
        <thead>
          <tr>
            <th className="text-left">Profile</th>
            <th>Cap</th>
            <th>Ball</th>
            <th>Walls</th>
            <th>Speed</th>
            <th>Moved</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          {[...rows, ...(stock ? [] : [{ ...current, name: 'Custom' }])].map((r) => (
            <tr
              key={r.name}
              className={r.name === (stock ? profile : 'Custom') ? 'font-bold text-tg-button' : ''}
            >
              <td className="py-1 text-left">
                {r.name}
                {r.goal !== null ? ' ⚽' : ''}
              </td>
              <td>{Math.round(r.capTravel)}</td>
              <td>{Math.round(r.ballTravel)}</td>
              <td>{r.walls}</td>
              <td>{r.speed?.toFixed(1) ?? '—'}</td>
              <td>{r.moved}</td>
              <td>{r.seconds.toFixed(2)}s</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-tg-hint">
        Cap and ball travel in pitch units · Walls counts cap rebounds · Speed is ball speed at
        first contact in units per step · Moved counts caps travelling at least one unit.
      </p>
      <details className="mt-2">
        <summary>Start and finish · {stock ? profile : 'Custom'}</summary>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {[state, current.end].map((pos, i) => (
            <div key={i}>
              <svg viewBox="-20 -50 640 1100" className="w-full rounded-lg bg-emerald-900">
                <path
                  d="M0 0H600V1000H0Z M0 500H600 M200 0V-45H400V0 M200 1000V1045H400V1000"
                  fill="none"
                  stroke="white"
                  strokeWidth="4"
                />
                {pos.caps.map((p, j) => (
                  <circle
                    key={j}
                    cx={p.x}
                    cy={p.y}
                    r="32"
                    fill={colours[j < 5 ? 0 : 1]}
                    stroke="white"
                    strokeWidth={j === state.turn * 5 + move.cap ? 8 : 0}
                  />
                ))}
                <circle cx={pos.ball.x} cy={pos.ball.y} r="18" fill="white" />
              </svg>
              <p className="text-center">
                {i === 0 ? 'Before' : current.goal === null ? 'After' : 'Goal'}
              </p>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}

function Comparison({ trial, profile }: { trial: Trial; profile: Profile }) {
  const rows = useMemo(() => {
    const {
      before: { state },
      move,
    } = trial;
    return Object.entries(presets).map(([name, settings]) => {
      let previous = state.ball;
      let distance = 0;
      const result = simulate(
        state,
        { ...move, seat: state.turn },
        { ...settings, ...profiles[profile] },
        ({ ball }) => {
          distance += Math.hypot(ball.x - previous.x, ball.y - previous.y);
          previous = ball;
        },
      );
      return (
        <tr key={name}>
          <td>{name}</td>
          <td className="text-right">{(result.steps / HZ).toFixed(2)} s</td>
          <td className="text-right">
            {Math.round(distance)}
            {result.goal !== null ? ' · Goal' : ''}
          </td>
        </tr>
      );
    });
  }, [trial, profile]);
  return (
    <table className="w-full text-left text-sm tabular-nums">
      <caption className="mb-1 text-left text-xs text-tg-hint">
        Ball roll presets · {profile} gameplay · ball travel in pitch units
      </caption>
      <thead>
        <tr>
          <th>Preset</th>
          <th className="text-right">Shot time</th>
          <th className="text-right">Ball travel</th>
        </tr>
      </thead>
      <tbody>{rows}</tbody>
    </table>
  );
}

export default function Lab() {
  const [view, dispatch] = useReducer(playback, defaults, (settings) => {
    const first = start(settings);
    return open({ ...first, state: { ...first.state, ...drill, shots: 2, isKickoff: false } });
  });
  const [tuning, setTuning] = useState(defaults);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  function selectProfile(name: Profile) {
    setProfile(name);
    setPreset(DEFAULT_PRESET);
    setTuning({ ...defaults, ...profiles[name] });
    setFixed(true);
    setVariant(DEFAULT_POWER.variant);
  }
  const [guideName, setGuideName] = useState<GuideName>('Progressive');
  const [guide, setGuide] = useState(guides.Progressive);
  const [scores, setScores] = useState<
    Record<string, { hits: number; shots: number; error: number }>
  >({});
  const custom = guide !== guides[guideName];
  function chooseGuide(name: GuideName) {
    setGuideName(name);
    setGuide(guides[name]);
  }
  const [variant, setVariant] = useState<PowerSettings['variant']>(DEFAULT_POWER.variant);
  const [fixed, setFixed] = useState(DEFAULT_POWER.fixed);
  const [buzz, setBuzz] = useState(DEFAULT_POWER.buzz);
  const [preset, setPreset] = useState<Preset>(DEFAULT_PRESET);
  const [last, setLast] = useState<Trial | null>(null);
  const [formations, setFormations] = useState(BOTH_DEFAULT);
  // The setup screen shown without a server, to iterate on its design.
  const [setupView, setSetupView] = useState<(typeof SETUP_VIEWS)[number] | null>(null);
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
      const shooter = shooters.get(move.cap);
      if (shown.state.caps === drill.caps && shooter && !custom) {
        const key = guideName + shooter;
        const { ball } = value.state;
        const hit = ball.x !== drill.ball.x || ball.y !== drill.ball.y;
        setScores((old) => {
          const prev = old[key] ?? { hits: 0, shots: 0, error: 0 };
          return {
            ...old,
            [key]: {
              hits: prev.hits + Number(hit),
              shots: prev.shots + 1,
              error: prev.error + aimError(move),
            },
          };
        });
      }
      setLast({ before: shown, move });
      tap();
      dispatch({
        type: 'confirmed',
        snapshot: { ...shown, version: shown.version + 1, state: value.state },
      });
    }
  }
  // The player to shoot runs out of time (ADR 0024): its clip, without a server.
  function timeOut() {
    const value = timeout(shown.state, turn);
    if (!value.ok) return;
    setLast(null);
    dispatch({
      type: 'confirmed',
      snapshot: { ...shown, version: shown.version + 1, state: value.state },
    });
  }
  function replay(demo: boolean | 'bank' = false) {
    let source = last;
    if (demo) {
      const before = start(tuning);
      setFormations(BOTH_DEFAULT);
      before.state = initialState(0, tuning, 12345);
      before.state.caps[0] = { x: 300, y: 680 };
      before.state.isKickoff = false;
      before.state.shots = 2;
      source = { before, move: { cap: 0, dx: 0, dy: -320 } };
      if (demo === 'bank') {
        before.state.caps[0] = { x: 300, y: 580 };
        before.state.ball = { x: 445, y: 545 };
        source.move = { cap: 0, dx: 950, dy: 0 };
      }
    }
    if (!source) return;
    const before = { ...source.before, round: shown.round + 1, version: shown.version + 1 };
    const value = applyMove(before.state, before.state.turn, source.move, tuning);
    if (!value.ok) return;
    setLast(source);
    dispatch({ type: 'refresh', snapshot: before });
    dispatch({
      type: 'confirmed',
      snapshot: { ...before, version: before.version + 1, state: value.state },
    });
    window.scrollTo(0, 0);
  }
  function reset(next = tuning, lineup = formations) {
    setLast(null);
    dispatch({
      type: 'refresh',
      snapshot: { ...start(next, lineup), round: shown.round + 1, version: shown.version + 1 },
    });
  }
  function practice(kickoff: boolean, guideDrill = false) {
    const next = placed(tuning, formations, 12345);
    setLast(null);
    dispatch({
      type: 'refresh',
      snapshot: {
        ...shown,
        round: shown.round + 1,
        version: shown.version + 1,
        state: { ...next, ...(guideDrill && drill), isKickoff: kickoff, shots: kickoff ? 0 : 2 },
      },
    });
    window.scrollTo(0, 0);
  }
  function formation(seat: 0 | 1, id: FormationId) {
    const lineup: Formations = seat === 0 ? [id, formations[1]] : [formations[0], id];
    setFormations(lineup);
    reset(tuning, lineup);
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <fieldset disabled={busy || !!setupView} className="grid grid-cols-4 gap-1 text-xs">
        <legend className="sr-only">Gameplay profile</legend>
        {profileNames.map((name) => (
          <button
            key={name}
            aria-pressed={profile === name}
            className="rounded-xl bg-tg-surface py-3 font-semibold aria-pressed:bg-tg-button aria-pressed:text-tg-button-text"
            onClick={() => selectProfile(name)}
          >
            {name}
          </button>
        ))}
      </fieldset>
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
        {setupView ? (
          <Setup
            key={setupView}
            phase={setupView}
            seat={setupView === 'watching' ? null : 0}
            chosen={formations[0]}
            initial={formations[0]}
            sending={false}
            onConfirm={(id) => {
              formation(0, id);
              setSetupView(null);
            }}
          />
        ) : (
          <MatchPitch
            key={shown.round}
            guide={guide}
            powerSettings={{
              exponent: tuning.exponent,
              variant,
              fixed: variant !== 'original' && fixed,
              buzz: variant !== 'original' && buzz,
            }}
            rolling={preset === DEFAULT_PRESET}
            view={view}
            dispatch={dispatch}
            flipped={flipped}
            play={busy || result ? undefined : shoot}
            tuning={tuning}
            pull={tuning.pull}
            touch={tuning.touch}
            onZoom={setZoom}
          />
        )}
      </div>
      <div className="flex justify-between gap-2 text-sm">
        <strong aria-live="polite">{status}</strong>
        <span className="text-tg-hint tabular-nums">
          {zoom && `zoom ${zoom.scale.toFixed(2)} · `}
          {shots} / 60 shots
        </span>
      </div>
      <fieldset disabled={busy || !!setupView} className="flex gap-2 text-sm">
        <button className="flex-1 rounded-xl bg-tg-surface py-2" onClick={() => replay('bank')}>
          Bank demo
        </button>
        <button
          className="flex-1 rounded-xl bg-tg-surface py-2 disabled:opacity-40"
          disabled={!last}
          onClick={() => {
            if (last) {
              dispatch({
                type: 'refresh',
                snapshot: { ...last.before, round: shown.round + 1, version: shown.version + 1 },
              });
              window.scrollTo(0, 0);
            }
          }}
        >
          Retry by hand
        </button>
        <button
          disabled={!last}
          className="flex-1 rounded-xl bg-tg-button py-2 text-tg-button-text disabled:opacity-40"
          onClick={() => replay()}
        >
          Replay
        </button>
      </fieldset>
      <p className="text-xs text-tg-hint">
        Pull {tuning.pull}px · Curve {tuning.exponent} · Wall {tuning.capWallBounce} · Cap{' '}
        {tuning.capCapBounce} · Retain {Math.round(tuning.firstHitRetention * 100)}%
      </p>
      <p className="text-xs">
        Switch profiles and replay the same shot to compare physics. Retry by hand to feel the pull
        and power curve.
      </p>
      {last && !busy && <GameplayComparison trial={last} profile={profile} tuning={tuning} />}
      <fieldset disabled={busy || !!setupView} className="flex items-center gap-2 text-sm">
        <select
          aria-label="Aim guide"
          className="min-w-0 flex-1 rounded-xl bg-tg-surface p-2"
          value={guideName}
          onChange={(e) => chooseGuide(e.target.value as GuideName)}
        >
          {Object.keys(guides).map((name) => (
            <option key={name} value={name}>
              {name}
              {custom && guideName === name ? ' *' : ''}
            </option>
          ))}
        </select>
        <button
          className="rounded-xl bg-tg-button px-3 py-2 text-tg-button-text"
          onClick={() => practice(false, true)}
        >
          Reset drill
        </button>
      </fieldset>
      <p className="text-tg-hint text-xs">
        {shown.state.caps === drill.caps
          ? 'Aim with the blue cap by the centre spot (Near) or the blue keeper (Far). Reset the drill before each shot.'
          : 'Reset drill to compare the same two shots, or keep playing.'}
      </p>
      <section className="rounded-2xl bg-tg-surface p-3 text-sm">
        <div className="flex justify-between font-semibold">
          Ball moved / shots · mean error
          <button className="text-xs underline" onClick={() => setScores({})}>
            Clear results
          </button>
        </div>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead>
            <tr>
              <th>Guide</th>
              <th>Near</th>
              <th>Far</th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(guides).map((name) => (
              <tr
                key={name}
                className={name === guideName && !custom ? 'font-bold' : 'text-tg-hint'}
              >
                <td>{name}</td>
                {Array.from(shooters.values(), (side) => {
                  const score = scores[name + side];
                  return (
                    <td key={side}>
                      {score
                        ? score.hits +
                          ' / ' +
                          score.shots +
                          ' · ' +
                          (score.error / score.shots).toFixed(1) +
                          '°'
                        : '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-tg-hint">
          Aim through the centre of the ball. A smaller angle means better aim. Only the first shot
          after reset counts. Replays and custom guides are excluded.
        </p>
      </section>
      <details className="rounded-2xl bg-tg-surface p-3 text-sm">
        <summary>Guide settings</summary>
        <fieldset disabled={busy}>
          {controls.map(([key, label, max, step]) => (
            <label key={key} className="mt-3 flex flex-wrap justify-between">
              {label}
              <span>{guide[key]}</span>
              <input
                className="w-full"
                type="range"
                min={0}
                max={max}
                step={step}
                value={guide[key]}
                onChange={(e) => setGuide({ ...guide, [key]: Number(e.target.value) })}
              />
            </label>
          ))}
          <button onClick={() => chooseGuide(guideName)}>Restore guide</button>
        </fieldset>
      </details>
      <fieldset disabled={busy || !!setupView} className="flex flex-col gap-2 text-sm">
        <div className="flex gap-2">
          <select
            aria-label="Power guide"
            className="min-w-0 flex-1 rounded-xl bg-tg-surface p-2"
            value={variant}
            onChange={(e) => setVariant(e.target.value as PowerSettings['variant'])}
          >
            <option value="original">Original · bar</option>
            <option value="minimal">A · Arrow only</option>
            <option value="live">B · Live %</option>
            <option value="context">C · Limit only</option>
          </select>
          <select
            aria-label="Pull scale"
            className="min-w-0 flex-1 rounded-xl bg-tg-surface p-2"
            value={variant !== 'original' && fixed ? 'fixed' : 'adapted'}
            disabled={variant === 'original'}
            onChange={(e) => setFixed(e.target.value === 'fixed')}
          >
            <option value="fixed">Fixed pull</option>
            <option value="adapted">Adapted pull</option>
          </select>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button className="flex-1 rounded-xl bg-tg-surface py-2" onClick={() => practice(true)}>
            Kick-off · 46%
          </button>
          <button className="flex-1 rounded-xl bg-tg-surface py-2" onClick={() => practice(false)}>
            Normal · 100%
          </button>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={variant !== 'original' && buzz}
              disabled={variant === 'original'}
              onChange={(e) => setBuzz(e.target.checked)}
            />
            Limit buzz
          </label>
        </div>
      </fieldset>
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
      <div className="flex gap-2 text-sm">
        {([0, 1] as const).map((seat) => (
          <label key={seat} className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-tg-hint text-xs">{team[seat]} formation</span>
            <select
              className="w-full min-w-0 rounded-xl bg-tg-surface px-2 py-2"
              value={formations[seat]}
              disabled={busy}
              onChange={(e) => formation(seat, e.target.value as FormationId)}
            >
              {FORMATION_IDS.map((id) => (
                <option key={id} value={id}>
                  {FORMATION_TEXT[id].name} · {FORMATION_TEXT[id].shape}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-tg-hint text-xs">Setup screen</span>
          <select
            className="w-full min-w-0 rounded-xl bg-tg-surface px-2 py-2"
            value={setupView ?? 'off'}
            onChange={(e) =>
              setSetupView(e.target.value === 'off' ? null : (e.target.value as typeof setupView))
            }
          >
            <option value="off">Off</option>
            {SETUP_VIEWS.map((v) => (
              <option key={v} value={v}>
                {v[0]!.toUpperCase() + v.slice(1)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <h2 className="text-sm font-semibold">Ball roll comparison</h2>
      <fieldset disabled={busy || !!setupView} className="grid min-w-0 grid-cols-3 gap-2 text-sm">
        <select
          aria-label="Ball roll preset"
          className="col-span-3 w-full rounded-xl bg-tg-surface p-2"
          value={preset}
          onChange={(e) => {
            const id = e.target.value as Preset;
            setPreset(id);
            setTuning({ ...presets[id], ...profiles[profile] });
          }}
        >
          {Object.keys(presets).map((id) => (
            <option key={id}>{id}</option>
          ))}
        </select>
        <button className="rounded-xl bg-tg-surface p-2" onClick={() => replay(true)}>
          Demo shot
        </button>
        <button
          disabled={!last}
          className="rounded-xl bg-tg-button p-2 text-tg-button-text disabled:opacity-40"
          onClick={() => replay()}
        >
          Replay roll
        </button>
        <button
          disabled={!!result}
          className="rounded-xl bg-tg-surface p-2 disabled:opacity-40"
          onClick={timeOut}
        >
          Timeout
        </button>
      </fieldset>
      {last && !busy && <Comparison trial={last} profile={profile} />}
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
                }}
              />
            </label>
          ))}
          <button
            className="mt-3 rounded-xl bg-tg-surface px-3 py-2"
            onClick={() => {
              chooseGuide('Progressive');
              setBuzz(DEFAULT_POWER.buzz);
              selectProfile(DEFAULT_PROFILE);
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
