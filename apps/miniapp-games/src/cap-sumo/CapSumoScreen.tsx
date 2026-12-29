import type { GameLookup } from '@xesmona/games/api';
import { SHOT_LIMIT, capSumo, capsLeft, type Move } from '@xesmona/games/cap-sumo';
import { useCallback, useEffect, useReducer } from 'react';
import { SESSION_EXPIRED } from '../games/errors';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { colours } from '../slingshot/Token';
import { enterFullscreen, exitFullscreen, feel, tap } from '../telegram';
import { edgeAt, isSoon, shrinkText } from './edge';
import { Platform } from './Platform';
import { enter, playback, type Snapshot } from './playback';
import { ShotReplay } from './ShotReplay';

/** The limit is only worth mentioning when it is near. */
const LAST_SHOTS = 10;

export default function CapSumoScreen({ snapshot }: { snapshot: GameLookup }) {
  const initial = snapshot as Snapshot;
  const [view, dispatch] = useReducer(playback, initial, enter);
  const { shown, queue, recovering } = view;
  const { outcome, notice, channel, sending, play, refresh } = useGame(
    capSumo,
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
  const { state, you } = shown;
  const ready = !active && !recovering && !sending && isMyTurn(shown, outcome);
  const flipped = you === 1;
  const edge = edgeAt(state.shots);
  const left = SHOT_LIMIT - state.shots;
  const hint =
    ready && state.shots < 2
      ? 'Pull back a cap and release'
      : left <= LAST_SHOTS
        ? `${left} ${left === 1 ? 'shot' : 'shots'} left`
        : shrinkText(edge);
  const watching = you === null;
  // Felt when the cap goes, not when the result shows, unlike the shared haptics (ADR 0017).
  const onFall = useCallback(() => {
    if (!watching) feel({ kind: 'moment', strength: 'heavy' });
  }, [watching]);
  const onDone = useCallback(() => {
    if (shot) dispatch({ type: 'complete', shot });
  }, [shot]);
  function shoot(move: Move) {
    tap();
    void play(move);
  }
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
      seatDetail={(seat) => {
        const count = capsLeft(state.caps, seat);
        return (
          <strong
            className="tabular-nums"
            aria-label={`${count} ${count === 1 ? 'cap' : 'caps'} left`}
          >
            {count}
          </strong>
        );
      }}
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
            shown.status === 'playing' &&
            hint && <span className="text-tg-hint min-w-0 truncate text-xs">{hint}</span>
          )}
        </div>
      )}
    >
      {active ? (
        <ShotReplay
          // The server's answer replaces the target, but must not start the shot again.
          key={`${active.target.round}-${active.target.state.shots}`}
          last={active.shot}
          shots={active.target.state.shots - 1}
          flipped={flipped}
          bot={active.bot}
          onFall={onFall}
          onDone={onDone}
        />
      ) : (
        <Platform
          caps={state.caps}
          radius={edge.radius}
          next={edge.next}
          soon={isSoon(edge)}
          flipped={flipped}
          player={ready ? you : null}
          onShoot={ready ? shoot : undefined}
        />
      )}
    </GameShell>
  );
}
