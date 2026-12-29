import type { GuideSettings } from './guide';
import { initialSkin, rotations, type Skin } from './roll';
import { useEffect, useMemo, useReducer, useState, type Dispatch } from 'react';
import {
  caps,
  SHOT_LIMIT,
  maxShot,
  DEFAULTS,
  isSetup,
  isTimeout,
  type CapsView,
  type Tuning,
  type Move,
} from '@xesmona/games/caps';
import { other, type Seat } from '@xesmona/games';
import type { ClockSnapshot, GameLookup } from '@xesmona/games/api';
import { clockEndsInMs, clockStartsInMs } from '../games/clock/logic';
import type { GameFeedback } from '../games/feedback';
import { SESSION_EXPIRED } from '../games/errors';
import { GameShell } from '../games/GameShell';
import { isMyTurn, playerName } from '../games/status';
import { useGame } from '../games/useGame';
import { enterFullscreen, exitFullscreen, tap } from '../telegram';
import type { PowerSettings, Zoom } from './aim';
import { deviceStorage, lastFormation, rememberFormation } from './formations';
import { colours } from '../slingshot/Token';
import { Pitch } from './Pitch';
import {
  animate,
  frameIndex,
  enter,
  playback,
  sample,
  type Snapshot,
  type Action,
  type Playback,
  type Clip,
} from './playback';
import { Setup } from './Setup';
import { footerHint, setupPhase } from './phase';

const feedback: GameFeedback<CapsView> = {
  moment: (a, b) => (a.score[0] < b.score[0] || a.score[1] < b.score[1] ? 'heavy' : null),
  // Choosing a formation is no one's turn: no buzz until the kick-off (ADR 0023).
  inSetup: isSetup,
};

interface RunningProps {
  skin: Skin | undefined;
  onRest: (skin: Skin) => void;
  clip: Clip;
  dispatch: Dispatch<Action>;
  flipped: boolean;
  tuning: Tuning;
}

// Keyed by round and shot. HTTP acknowledgements update the target, but they
// must never restart the timeline or postpone the goal.
function Running({ skin, onRest, clip, dispatch, flipped, tuning }: RunningProps) {
  const { shot, bot } = clip;
  const run = useMemo(() => animate(shot, tuning, bot), [shot, tuning, bot]);
  const skins = useMemo(() => skin && rotations(run.frames, skin), [run, skin]);
  const [elapsed, setElapsed] = useState(0);
  const target = clip.target.state;
  const shown = sample(run, target, elapsed);
  useEffect(() => {
    const start = performance.now();
    let crossed = false;
    let id: number;
    function tick(now: number) {
      const ms = Math.max(0, now - start);
      if (!crossed && run.goal !== null && ms >= run.duration) {
        crossed = true;
        dispatch({ type: 'crossed', shot });
      }
      setElapsed(ms);
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [run, dispatch, shot]);
  useEffect(() => {
    if (shown.done) {
      onRest(run.goal === null ? (skins?.at(-1) ?? initialSkin) : initialSkin);
      dispatch({ type: 'complete', shot });
    }
  }, [shown.done, dispatch, shot, onRest, run.goal, skins]);
  return (
    <Pitch
      skin={skins?.[frameIndex(run, elapsed)]}
      player={null}
      flipped={flipped}
      board={shown.position}
      highlight={shown.highlight}
      goal={shown.crossed ? run.goal : null}
      banner={run.timeout ? 'time' : 'goal'}
    />
  );
}

export { kickoffHint } from './phase';

export function MatchPitch({
  guide,
  powerSettings,
  view,
  dispatch,
  flipped,
  play,
  tuning = DEFAULTS,
  rolling = true,
  pull,
  touch,
  onZoom,
}: {
  view: Playback;
  dispatch: Dispatch<Action>;
  flipped: boolean;
  play: ((m: Move) => void) | undefined;
  tuning?: Tuning;
  rolling?: boolean;
  guide?: GuideSettings;
  powerSettings?: PowerSettings;
  pull?: number;
  touch?: number;
  onZoom?: (zoom: Zoom | null) => void;
}) {
  const [skin, setSkin] = useState(initialSkin);
  const active = view.queue[0];
  const state = view.shown.state;
  return active ? (
    <Running
      // A timeout (ADR 0024) doesn't change `shots`: it counts as a clip of its own.
      key={`${active.target.round}-${active.target.state.shots}-${timeoutCount(active.target)}`}
      skin={rolling ? skin : undefined}
      onRest={setSkin}
      clip={active}
      dispatch={dispatch}
      flipped={flipped}
      tuning={tuning}
    />
  ) : (
    <Pitch
      guide={guide}
      powerSettings={powerSettings}
      skin={rolling ? skin : undefined}
      board={state}
      limit={maxShot(state)}
      flipped={flipped}
      player={play ? state.turn : null}
      {...(play && { onShoot: play })}
      {...(pull && { pull })}
      {...(touch && { touch })}
      {...(onZoom && { onZoom })}
    />
  );
}

const timeoutCount = ({ state }: Snapshot) =>
  (state.timeouts?.[0] ?? 0) + (state.timeouts?.[1] ?? 0);

/**
 * Where `seat`'s own clock stands in a competitive game: `waiting` for the start countdown or the
 * replay of the last move (ADR 0024), `running`, or `out` once it shows zero and the server has
 * yet to apply the timeout. Only `running` may shoot: a shot at zero would be refused, and its
 * prediction would show a goal that doesn't count. Re-renders when the stage changes; a new
 * snapshot (the timeout, or a server that still had time) starts over.
 */
function useOwnClock(clock: ClockSnapshot | null, seat: Seat | null, skewMs: () => number) {
  // The run this seat's clock is on; null when it isn't the one to run.
  const run =
    clock && seat !== null && clock.runningSeat === seat && clock.since !== null
      ? `${clock.since}:${clock.ms[seat]}`
      : null;
  const [stage, setStage] = useState<{ run: string; stage: 'running' | 'out' } | null>(null);
  useEffect(() => {
    if (run === null) return;
    const now = Date.now();
    const skew = skewMs();
    const startsIn = clockStartsInMs(clock, seat, now, skew);
    const endsIn = clockEndsInMs(clock, seat, now, skew) ?? 0;
    const timers = [
      setTimeout(() => setStage({ run, stage: 'running' }), startsIn),
      setTimeout(() => setStage({ run, stage: 'out' }), endsIn),
    ];
    return () => timers.forEach(clearTimeout);
  }, [clock, seat, run, skewMs]);
  if (run === null) return 'running';
  return stage?.run === run ? stage.stage : 'waiting';
}

export default function CapsScreen({ snapshot }: { snapshot: GameLookup }) {
  const initial = snapshot as Snapshot;
  const [view, dispatch] = useReducer(playback, initial, enter);
  const { shown, recovering, queue } = view;
  const {
    snapshot: latest,
    outcome,
    notice,
    channel,
    sending,
    play,
    refresh,
    clock: clockControls,
  } = useGame(caps, initial, undefined, feedback, { shown, onUpdate: dispatch });
  // The pitch takes the whole phone screen while the match is open.
  useEffect(() => {
    enterFullscreen();
    return exitFullscreen;
  }, []);
  const phase = setupPhase(shown);
  const me = shown.you;
  // The viewer's own formation is in their view once confirmed: remember it for the next round,
  // whichever device confirmed it.
  const mine = me === null ? null : shown.state.formations[me];
  useEffect(() => {
    if (mine) rememberFormation(deviceStorage(), mine);
  }, [mine]);
  // The clocks are the latest game's: the board may still be playing the shot that stopped one.
  const ownClock = useOwnClock(latest.clock, me, clockControls.skewMs);
  const myTurn = !phase && !recovering && !sending && !queue.length && isMyTurn(shown, outcome);
  const ready = myTurn && ownClock === 'running';
  const active = queue[0];
  const status = recovering
    ? 'Syncing the match…'
    : phase === 'choose'
      ? '' // No row: the cards and their button say it all (see `footer`).
      : phase === 'waiting'
        ? `Waiting for ${me === null ? '…' : playerName(shown, me === 0 ? 1 : 0)} to choose…`
        : phase === 'watching'
          ? 'The players are choosing formations · watching'
          : myTurn && ownClock === 'out'
            ? 'Time’s up…' // Until the server applies the timeout.
            : active && isTimeout(active.shot)
              ? `Time! A goal for ${playerName(shown, other(active.shot.seat))}`
              : active && !outcome
                ? active.bot
                  ? 'Bot’s shot…'
                  : 'Shot in play…'
                : undefined;
  // How to shoot until each player has taken a shot, the opponent's formation until the first
  // shot, and the kick-off cap on power whenever it applies.
  const hint = footerHint(shown, outcome, ready);
  function shoot(move: Move) {
    tap();
    void play(move);
  }
  return (
    <GameShell
      snapshot={shown}
      outcome={outcome}
      sending={sending}
      status={status}
      channel={channel}
      notice={recovering || notice === SESSION_EXPIRED ? notice : undefined}
      seatColor={(seat) => colours[seat]}
      clock={clockControls}
      clockSnapshot={latest.clock}
      lobbyText="The clocks start once both formations are chosen"
      immersive
      footer={(line) =>
        phase === 'choose' && !recovering ? null : recovering ? (
          <div className="flex flex-col items-center gap-2">
            <span className="font-semibold" aria-live="polite">
              {line}
            </span>
            <button
              type="button"
              className="rounded-xl bg-tg-button px-4 py-2 text-tg-button-text"
              onClick={() => void refresh()}
            >
              Refresh match
            </button>
          </div>
        ) : (
          // One row: the status, a hint while it helps, and the shots left.
          <div className="flex items-baseline justify-between gap-3">
            <span className="shrink-0 font-semibold whitespace-nowrap" aria-live="polite">
              {line}
            </span>
            {hint && <span className="text-tg-hint min-w-0 truncate text-xs">{hint}</span>}
            {!outcome && !phase && (
              <span className="text-tg-hint shrink-0 text-xs tabular-nums">
                {SHOT_LIMIT - shown.state.shots} shots left
              </span>
            )}
          </div>
        )
      }
      seatDetail={(seat) => (
        <strong className="tabular-nums" aria-label={`${shown.state.score[seat]} goals`}>
          {shown.state.score[seat]}
        </strong>
      )}
    >
      {phase ? (
        // A new round opens a new setup, preselecting the last choice again.
        <Setup
          key={shown.round}
          phase={phase}
          seat={me}
          chosen={mine}
          initial={lastFormation(deviceStorage())}
          sending={sending}
          onConfirm={(formation) => {
            tap();
            void play({ formation });
          }}
        />
      ) : (
        <MatchPitch
          view={view}
          dispatch={dispatch}
          flipped={shown.you === 1}
          play={ready ? shoot : undefined}
        />
      )}
    </GameShell>
  );
}
