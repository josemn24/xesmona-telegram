import { other } from '@xesmona/games';
import type { GameLookup } from '@xesmona/games/api';
import {
  HOLES,
  SHOT_LIMIT,
  capGolf,
  totalOf,
  type Move,
  type PlayedShot,
} from '@xesmona/games/cap-golf';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { SESSION_EXPIRED } from '../games/errors';
import { GameShell } from '../games/GameShell';
import { isMyTurn, playerName } from '../games/status';
import { useGame } from '../games/useGame';
import { colours } from '../slingshot/Token';
import { enterFullscreen, exitFullscreen, feel, tap } from '../telegram';
import { Course } from './Course';
import { enter, playback, type Snapshot } from './playback';
import { Scorecard } from './Scorecard';
import { ShotReplay } from './ShotReplay';

/** How long both players' shots on a hole stay before the next one. */
const CARD_MS = 2600;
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
  /** The shot that ended a hole, once it has played: its scorecard is on screen. */
  const [carded, setCarded] = useState<PlayedShot>();
  const card = active !== undefined && carded === shot;
  const { you } = shown;
  // The counters go up when a shot ends, and stay on the hole while its scorecard shows.
  const state = card ? active.target.state : shown.state;
  const hole = shot?.hole ?? state.hole;
  const ready = !active && !recovering && !sending && isMyTurn(shown, outcome);
  const names = [playerName(shown, 0), playerName(shown, 1)] as const;

  const endsHole = active !== undefined && active.target.state.hole !== hole;
  const onDone = useCallback(() => {
    if (!shot) return;
    if (endsHole) setCarded(shot);
    else dispatch({ type: 'complete', shot });
  }, [shot, endsHole]);
  useEffect(() => {
    if (!card || !shot) return;
    const id = setTimeout(() => dispatch({ type: 'complete', shot }), CARD_MS);
    return () => clearTimeout(id);
  }, [card, shot]);
  const watching = you === null;
  // Felt when the cap drops, not when the result shows, unlike the shared haptics (ADR 0017).
  const onHoled = useCallback(() => {
    if (!watching) feel({ kind: 'moment', strength: 'heavy' });
  }, [watching]);
  function shoot(move: Move) {
    tap();
    void play(move);
  }

  const place = `Hole ${hole + 1} of ${HOLES.length}`;
  const left = you === null ? SHOT_LIMIT : SHOT_LIMIT - state.strokes[you][hole]!;
  const hint = !ready
    ? place
    : state.shots < 2
      ? 'Pull back your cap and release'
      : left <= LAST_SHOTS
        ? `${left} ${left === 1 ? 'shot' : 'shots'} left on this hole`
        : state.finished[other(you!)]
          ? `${place} · you finish it alone`
          : place;
  return (
    <GameShell
      snapshot={shown}
      outcome={outcome}
      sending={sending}
      status={
        recovering
          ? 'Syncing the match…'
          : card
            ? `Hole ${hole + 1} finished`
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
          This hole {state.strokes[seat][hole]} · Total{' '}
          <strong className="text-tg-text">{totalOf(state, seat)}</strong>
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
            !outcome &&
            shown.status === 'playing' && (
              <span className="text-tg-hint min-w-0 truncate text-xs">{hint}</span>
            )
          )}
        </div>
      )}
    >
      {active && !card ? (
        <ShotReplay
          // The server's answer replaces the target, but must not start the shot again.
          key={`${active.target.round}-${active.target.state.shots}`}
          shot={active.shot}
          bot={active.bot}
          onHoled={onHoled}
          onDone={onDone}
        />
      ) : (
        <Course
          hole={HOLES[hole]!}
          // Nobody is left on a hole that has ended.
          caps={card ? [null, null] : state.caps}
          player={ready ? you : null}
          onShoot={ready ? shoot : undefined}
        />
      )}
      {(card || outcome) && (
        <Scorecard
          title={card ? `Hole ${hole + 1} finished` : 'Final score'}
          strokes={state.strokes}
          holes={hole + 1}
          names={names}
        />
      )}
    </GameShell>
  );
}
