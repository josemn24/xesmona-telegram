// What every game screen shares around its board: the players, the status line, notices and the
// end actions. A competitive game (ADR 0019) adds its lobby, the two clocks and the start
// countdown.
import { other, startingSeat, type Outcome, type Seat, type TurnState } from '@xesmona/games';
import type { GameSnapshot } from '@xesmona/games/api';
import { miniApp } from '@tma.js/sdk-react';
import type { ReactNode } from 'react';
import type { ChannelStatus } from '../realtime';
import { Clock } from './clock/Clock';
import { LobbyCountdown } from './clock/LobbyCountdown';
import { ReadyLobby } from './clock/ReadyLobby';
import { StartCountdown } from './clock/StartCountdown';
import { GAME_COMMANDS } from './screens';
import { playerName, statusText } from './status';

/** What a competitive game's parts of the shell need from `useGame` (ADR 0019). */
export interface ClockControls {
  /** Server time minus this device's, measured on the API's answers. */
  skewMs: () => number;
  ready: () => Promise<void>;
  readying: boolean;
  flag: () => void;
}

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
  /** A competitive game's lobby and clocks (`useGame`'s `clock`). */
  clock?: ClockControls;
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
  clock: controls,
  children,
}: GameShellProps<State>) {
  const starting = startingSeat(snapshot.mode ?? 'pvp', snapshot.round);
  const turn = snapshot.state.turn;
  const clock = controls && snapshot.clock;
  // The viewer's clock below the board and the opponent's above; spectators see seat 0 below.
  const bottom: Seat = snapshot.you ?? 0;
  const inReadyLobby = clock && snapshot.status === 'lobby';
  const inSetupLobby = clock && clock.lobby && snapshot.status === 'playing';
  const showClocks =
    clock && !clock.lobby && (snapshot.status === 'playing' || snapshot.status === 'finished');
  const clockOf = (seat: Seat) =>
    controls &&
    clock && (
      <Clock
        clock={clock}
        seat={seat}
        name={playerName(snapshot, seat)}
        mine={seat === snapshot.you}
        skewMs={controls.skewMs}
        onZero={controls.flag}
      />
    );
  const command = GAME_COMMANDS[snapshot.gameType];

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

      {inSetupLobby && controls && clock.lobby && (
        <p className="text-tg-hint text-center text-sm">
          ⏱ The clocks start once both fleets are placed ·{' '}
          <LobbyCountdown deadline={clock.lobby.deadline} skewMs={controls.skewMs} />
        </p>
      )}
      {showClocks && clockOf(other(bottom))}
      {inReadyLobby && controls ? (
        <ReadyLobby
          snapshot={snapshot}
          clock={clock}
          skewMs={controls.skewMs}
          ready={controls.ready}
          readying={controls.readying}
        />
      ) : (
        <div className="relative">
          {children}
          {showClocks && controls && <StartCountdown clock={clock} skewMs={controls.skewMs} />}
        </div>
      )}
      {showClocks && clockOf(bottom)}

      <p className="text-center text-lg font-semibold" aria-live="polite">
        {status ?? statusText(snapshot, outcome, sending)}
      </p>
      {notice && <p className="text-tg-hint text-center text-sm">{notice}</p>}
      {channel === 'offline' && snapshot.status === 'playing' && (
        <p className="text-tg-hint text-center text-xs">
          Live updates paused; the board refreshes when you come back.
        </p>
      )}
      {(snapshot.status === 'finished' ||
        (snapshot.clock !== null && snapshot.status === 'expired')) && (
        <div className="flex flex-col items-center gap-2">
          <p className="text-tg-hint text-center text-sm">
            {snapshot.clock
              ? `Start another with ${command ? `/${command}` : "the game's command"} in the chat.`
              : 'Tap Rematch in the chat to play again.'}
          </p>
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
