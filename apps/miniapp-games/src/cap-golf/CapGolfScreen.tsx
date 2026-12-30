import type { GameLookup } from '@xesmona/games/api';
import {
  SHOT_LIMIT,
  capGolf,
  holeOf,
  isHoled,
  isLastReply,
  shotsOf,
  type Move,
} from '@xesmona/games/cap-golf';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { SESSION_EXPIRED } from '../games/errors';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { colours } from '../slingshot/Token';
import { enterFullscreen, exitFullscreen, feel, tap } from '../telegram';
import { initialSkins, type Skins } from './ball';
import { Course } from './Course';
import { enter, playback, type Snapshot } from './playback';
import { ShotReplay } from './ShotReplay';

/** The limit is only worth mentioning when it is near. */
const LAST_SHOTS = 3;

export default function CapGolfScreen({ snapshot }: { snapshot: GameLookup }) {
  const initial = snapshot as Snapshot;
  const [view, dispatch] = useReducer(playback, initial, enter);
  const { shown, queue, recovering } = view;
  const { outcome, notice, channel, sending, play, refresh } = useGame(
    capGolf,
    initial,
    undefined,
    undefined,
    { shown, onUpdate: dispatch },
  );
  useEffect(() => {
    enterFullscreen();
    return exitFullscreen;
  }, []);
  const active = queue[0];
  const shot = active?.shot;
  // The counters go up when a shot ends.
  const { you, state } = shown;
  const ready = !active && !recovering && !sending && isMyTurn(shown, outcome);
  /** How the balls lie, so that each shot rolls them on from there. */
  const [skins, setSkins] = useState(initialSkins);
  const onDone = useCallback(
    (left: Skins) => {
      if (!shot) return;
      setSkins(left);
      dispatch({ type: 'complete', shot });
    },
    [shot],
  );
  const watching = you === null;
  // Felt when the ball drops, not when the result shows, unlike the shared haptics (ADR 0017).
  const onHoled = useCallback(() => {
    if (!watching) feel({ kind: 'moment', strength: 'heavy' });
  }, [watching]);
  function shoot(move: Move) {
    tap();
    void play(move);
  }

  const left = SHOT_LIMIT - (you === null ? 0 : shotsOf(state, you));
  const byDistance = outcome && !isHoled(state, 0) && !isHoled(state, 1);
  const hint = outcome
    ? byDistance && 'No ball went in: the nearest one wins'
    : isLastReply(state)
      ? ready
        ? 'Last shot: hole your ball to draw'
        : 'A ball is in: one last shot to draw'
      : ready &&
        (state.shots < 2
          ? 'Pull back your cap to hit your ball'
          : left <= LAST_SHOTS
            ? `${left} ${left === 1 ? 'shot' : 'shots'} left`
            : 'Your ball in the hole wins');
  return (
    <GameShell
      snapshot={shown}
      outcome={outcome}
      sending={sending}
      status={
        recovering
          ? 'Syncing the match…'
          : active
            ? active.bot
              ? 'Bot’s shot…'
              : 'Shot in play…'
            : undefined
      }
      channel={channel}
      notice={recovering || notice === SESSION_EXPIRED ? notice : undefined}
      seatColor={(seat) => colours[seat]}
      seatBelow={(seat) => (
        <span className="text-tg-hint text-xs font-normal tabular-nums" data-score={seat}>
          Shots <strong className="text-tg-text">{shotsOf(state, seat)}</strong> of {SHOT_LIMIT}
        </span>
      )}
      immersive
      footer={(line) => (
        <div className="flex items-baseline justify-between gap-3">
          <span className="shrink-0 font-semibold whitespace-nowrap" aria-live="polite">
            {line}
          </span>
          {recovering ? (
            <button
              type="button"
              className="rounded-xl bg-tg-button px-4 py-2 text-tg-button-text"
              onClick={() => void refresh()}
            >
              Refresh match
            </button>
          ) : (
            shown.status !== 'expired' &&
            hint && <span className="text-tg-hint min-w-0 truncate text-xs">{hint}</span>
          )}
        </div>
      )}
    >
      {active ? (
        <ShotReplay
          hole={holeOf(state)}
          // The server's answer replaces the target, but must not start the shot again.
          key={`${active.target.round}-${active.target.state.shots}`}
          shot={active.shot}
          start={skins}
          bot={active.bot}
          onHoled={onHoled}
          onDone={onDone}
        />
      ) : (
        <Course
          hole={holeOf(state)}
          pieces={state.pieces}
          skins={skins}
          player={ready ? you : null}
          onShoot={ready ? shoot : undefined}
        />
      )}
    </GameShell>
  );
}
