// What every game screen shares around its board: the players, the status line, notices and the
// end actions. A competitive game (ADR 0019) adds its lobby, a clock in each player's card and
// the start countdown.
import { other, startingSeat, type Outcome, type Seat, type TurnState } from '@xesmona/games';
import type { ClockSnapshot, GameSnapshot } from '@xesmona/games/api';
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
  /**
   * The clocks to show, when `snapshot` lags the confirmed game (Cap Football plays a shot before
   * showing its state, ADR 0024): the confirmed game's. `snapshot.clock` without it.
   */
  clockSnapshot?: ClockSnapshot | null;
  /** The line over a setup lobby, before both players' first moves start the clocks. */
  lobbyText?: string;
  /** What running out of time does, on the ready lobby: losing the game, without it. */
  timeoutText?: string;
  /**
   * A full-screen board (Cap Football): no page scroll, the board takes the height left and the
   * whole width, and the page clears Telegram's fullscreen safe areas.
   */
  immersive?: boolean;
  /**
   * Replaces the status line with the game's own row; receives the status text. Returning null
   * leaves the row out, for screens that need no status (Cap Football's formation cards).
   */
  footer?: (status: string) => ReactNode;
  /** The board. */
  children: ReactNode;
}

// The bound `--tg-viewport-*` variables (telegram.ts): device safe area plus the band of
// Telegram's own buttons in fullscreen. Zero outside fullscreen, so `env()` and 1rem still apply.
const immersivePadding = {
  height: 'var(--tg-viewport-height, 100dvh)',
  paddingTop:
    'max(1rem, env(safe-area-inset-top), calc(var(--tg-viewport-safe-area-inset-top, 0px) + var(--tg-viewport-content-safe-area-inset-top, 0px)))',
  paddingBottom:
    'max(0.75rem, env(safe-area-inset-bottom), calc(var(--tg-viewport-safe-area-inset-bottom, 0px) + var(--tg-viewport-content-safe-area-inset-bottom, 0px)))',
};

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
  clockSnapshot,
  lobbyText = 'The clocks start once both fleets are placed',
  timeoutText = 'Running out of time loses the game.',
  immersive = false,
  footer,
  children,
}: GameShellProps<State>) {
  const starting = startingSeat(snapshot.round);
  const turn = snapshot.state.turn;
  const clock = controls && (clockSnapshot === undefined ? snapshot.clock : clockSnapshot);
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
  const statusLine = status ?? statusText(snapshot, outcome, sending);
  const inset = immersive ? 'px-4' : '';
  const footerRow = footer?.(statusLine);

  return (
    <main
      className={
        immersive
          ? 'mx-auto flex max-w-md flex-col gap-2 overflow-hidden'
          : 'mx-auto flex min-h-dvh max-w-md flex-col gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))]'
      }
      style={immersive ? immersivePadding : undefined}
    >
      {/* Each player gets half the header, so a long name only shortens its own half. */}
      <header className={`flex items-center gap-2 text-sm ${inset}`}>
        {[starting, other(starting)].map((seat) => (
          <span
            key={seat}
            className={`flex min-w-0 flex-1 basis-0 gap-2 px-2.5 py-1 ${
              seatBelow || showClocks ? 'rounded-2xl' : 'rounded-full'
            } ${showClocks ? 'items-start py-2' : 'items-center'} ${
              seat === turn && outcome === null ? 'bg-tg-surface font-semibold' : ''
            }`}
          >
            <span
              // The outline keeps a dot that matches the background visible.
              className={`ring-tg-hint/60 size-3 shrink-0 rounded-full ring-1 ${
                showClocks ? 'mt-1' : ''
              }`}
              style={{ background: seatColor(seat) }}
              aria-hidden
            />
            <span className={`flex min-w-0 flex-1 flex-col ${showClocks ? 'gap-1.5' : 'gap-0.5'}`}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">{playerName(snapshot, seat)}</span>
                {seatDetail && (
                  <span className="shrink-0 whitespace-nowrap">{seatDetail(seat)}</span>
                )}
              </span>
              {seatBelow?.(seat)}
              {showClocks && clockOf(seat)}
            </span>
          </span>
        ))}
      </header>

      {inSetupLobby && controls && clock.lobby && (
        <p className="text-tg-hint text-center text-sm">
          ⏱ {lobbyText} ·{' '}
          <LobbyCountdown deadline={clock.lobby.deadline} skewMs={controls.skewMs} />
        </p>
      )}
      {inReadyLobby && controls ? (
        <ReadyLobby
          snapshot={snapshot}
          clock={clock}
          skewMs={controls.skewMs}
          ready={controls.ready}
          readying={controls.readying}
          timeoutText={timeoutText}
        />
      ) : (
        <div className={immersive ? 'relative flex min-h-0 flex-1 flex-col' : 'relative'}>
          {children}
          {showClocks && controls && <StartCountdown clock={clock} skewMs={controls.skewMs} />}
        </div>
      )}

      {footer ? (
        footerRow != null && <div className={inset}>{footerRow}</div>
      ) : (
        <p className="text-center text-lg font-semibold" aria-live="polite">
          {statusLine}
        </p>
      )}
      {notice && <p className={`text-tg-hint text-center text-sm ${inset}`}>{notice}</p>}
      {channel === 'offline' && snapshot.status === 'playing' && (
        <p className={`text-tg-hint text-center text-xs ${inset}`}>
          Live updates paused; the board refreshes when you come back.
        </p>
      )}
      {(snapshot.status === 'finished' ||
        (snapshot.clock !== null && snapshot.status === 'expired')) && (
        <div className={`flex flex-col items-center gap-2 ${inset}`}>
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
