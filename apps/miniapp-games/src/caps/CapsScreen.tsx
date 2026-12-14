import { useEffect, useMemo, useReducer, useState, type Dispatch } from 'react';
import {
  caps,
  SHOT_LIMIT,
  maxShot,
  KICKOFF_MAX_SHOT,
  MAX_SHOT,
  DEFAULTS,
  type State,
  type Tuning,
  type Move,
} from '@xesmona/games/caps';
import type { GameLookup } from '@xesmona/games/api';
import type { GameFeedback } from '../games/feedback';
import { SESSION_EXPIRED } from '../games/errors';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { tap } from '../telegram';
import { Pitch, colours } from './Pitch';
import {
  animate,
  open,
  playback,
  sample,
  type Snapshot,
  type Action,
  type Playback,
  type Clip,
} from './playback';

const feedback: GameFeedback<State> = {
  moment: (a, b) => (a.score[0] < b.score[0] || a.score[1] < b.score[1] ? 'heavy' : null),
};

interface RunningProps {
  clip: Clip;
  dispatch: Dispatch<Action>;
  flipped: boolean;
  tuning: Tuning;
}

// Keyed by round and shot. HTTP acknowledgements update the target, but they
// must never restart the timeline or postpone the goal.
function Running({ clip, dispatch, flipped, tuning }: RunningProps) {
  const { shot, bot } = clip;
  const run = useMemo(() => animate(shot, tuning, bot), [shot, tuning, bot]);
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
    if (shown.done) dispatch({ type: 'complete', shot });
  }, [shown.done, dispatch, shot]);
  return (
    <Pitch
      player={null}
      flipped={flipped}
      board={shown.position}
      highlight={shown.highlight}
      goal={shown.crossed ? run.goal : null}
    />
  );
}

export const kickoffHint = `Kick-off · ${(100 * KICKOFF_MAX_SHOT) / MAX_SHOT}% max power`;

export function MatchPitch({
  view,
  dispatch,
  flipped,
  play,
  tuning = DEFAULTS,
  pull,
  touch,
}: {
  view: Playback;
  dispatch: Dispatch<Action>;
  flipped: boolean;
  play: ((m: Move) => void) | undefined;
  tuning?: Tuning;
  pull?: number;
  touch?: number;
}) {
  const active = view.queue[0];
  const state = view.shown.state;
  return active ? (
    <Running
      key={`${active.target.round}-${active.target.state.shots}`}
      clip={active}
      dispatch={dispatch}
      flipped={flipped}
      tuning={tuning}
    />
  ) : (
    <Pitch
      board={state}
      limit={maxShot(state)}
      flipped={flipped}
      player={play ? state.turn : null}
      {...(play && { onShoot: play })}
      {...(pull && { pull })}
      {...(touch && { touch })}
    />
  );
}

export default function CapsScreen({ snapshot }: { snapshot: GameLookup }) {
  const initial = snapshot as Snapshot;
  const [view, dispatch] = useReducer(playback, initial, open);
  const { shown, recovering, queue } = view;
  const { outcome, notice, channel, sending, play, refresh } = useGame(
    caps,
    initial,
    undefined,
    feedback,
    { shown, onUpdate: dispatch },
  );
  const ready = !recovering && !sending && !queue.length && isMyTurn(shown, outcome);
  const status = recovering
    ? 'Syncing the match…'
    : queue.length && !outcome
      ? queue[0]?.bot
        ? 'Bot’s shot…'
        : 'Shot in play…'
      : undefined;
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
      seatDetail={(seat) => (
        <strong className="tabular-nums" aria-label={`${shown.state.score[seat]} goals`}>
          {shown.state.score[seat]}
        </strong>
      )}
    >
      <MatchPitch
        view={view}
        dispatch={dispatch}
        flipped={shown.you === 1}
        play={ready ? shoot : undefined}
      />
      {recovering ? (
        <button
          type="button"
          className="mx-auto mt-3 block rounded-xl bg-tg-button px-4 py-2 text-tg-button-text"
          onClick={() => void refresh()}
        >
          Refresh match
        </button>
      ) : outcome ? null : (
        <div className="text-tg-hint mt-2 flex items-center justify-between gap-2 text-xs">
          <span>
            {ready && maxShot(shown.state) === KICKOFF_MAX_SHOT
              ? kickoffHint
              : ready
                ? 'Pull back a cap and release'
                : 'First to 2 goals'}
          </span>
          <span className="tabular-nums">{SHOT_LIMIT - shown.state.shots} shots left</span>
        </div>
      )}
    </GameShell>
  );
}
