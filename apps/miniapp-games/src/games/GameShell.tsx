// What every game screen shares around its board: the players, the status line, notices and the
// end actions.
import { other, startingSeat, type Outcome, type Seat, type TurnState } from '@xesmona/games';
import type { GameSnapshot } from '@xesmona/games/api';
import { miniApp } from '@tma.js/sdk-react';
import type { ReactNode } from 'react';
import type { ChannelStatus } from '../realtime';
import { playerName, statusText } from './status';

interface GameShellProps<State extends TurnState> {
  snapshot: GameSnapshot<State>;
  outcome: Outcome;
  sending: boolean;
  notice: string | undefined;
  channel: ChannelStatus;
  /** The colour of a seat's pieces, shown next to its name. */
  seatColor: (seat: Seat) => string;
  /** Extra detail after a player's name (Walls: the walls left). Kept on one line. */
  seatDetail?: (seat: Seat) => ReactNode;
  /** A line under a player's name, for detail too wide to sit beside it (Sink the Fleet's ships). */
  seatBelow?: (seat: Seat) => ReactNode;
  /** Replaces the status line, for phases it doesn't know (Sink the Fleet's setup). */
  status?: string | undefined;
  /** The board. */
  children: ReactNode;
}

export function GameShell<State extends TurnState>({
  snapshot,
  outcome,
  sending,
  notice,
  channel,
  seatColor,
  seatDetail,
  seatBelow,
  status,
  children,
}: GameShellProps<State>) {
  const starting = startingSeat(snapshot.mode ?? 'pvp', snapshot.round);
  const turn = snapshot.state.turn;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
      {/* Each player gets half the header, so a long name only shortens its own half. */}
      <header className="flex items-center gap-2 text-sm">
        {[starting, other(starting)].map((seat) => (
          <span
            key={seat}
            className={`flex min-w-0 flex-1 basis-0 items-center gap-2 px-2.5 py-1 ${
              seatBelow ? 'rounded-2xl' : 'rounded-full'
            } ${seat === turn && outcome === null ? 'bg-tg-surface font-semibold' : ''}`}
          >
            <span
              // The outline keeps a dot that matches the background visible.
              className="ring-tg-hint/60 size-3 shrink-0 rounded-full ring-1"
              style={{ background: seatColor(seat) }}
              aria-hidden
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">{playerName(snapshot, seat)}</span>
                {seatDetail && (
                  <span className="shrink-0 whitespace-nowrap">{seatDetail(seat)}</span>
                )}
              </span>
              {seatBelow?.(seat)}
            </span>
          </span>
        ))}
      </header>

      {children}

      <p className="text-center text-lg font-semibold" aria-live="polite">
        {status ?? statusText(snapshot, outcome, sending)}
      </p>
      {notice && <p className="text-tg-hint text-center text-sm">{notice}</p>}
      {channel === 'offline' && snapshot.status === 'playing' && (
        <p className="text-tg-hint text-center text-xs">
          Live updates paused; the board refreshes when you come back.
        </p>
      )}
      {snapshot.status === 'finished' && (
        <div className="flex flex-col items-center gap-2">
          <p className="text-tg-hint text-center text-sm">Tap Rematch in the chat to play again.</p>
          {miniApp.close.isAvailable() && (
            <button
              type="button"
              className="bg-tg-button text-tg-button-text rounded-xl px-4 py-2"
              onClick={() => miniApp.close()}
            >
              Back to the chat
            </button>
          )}
        </div>
      )}
    </main>
  );
}
