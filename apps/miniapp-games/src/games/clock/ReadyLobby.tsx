// A competitive game's ready lobby (ADR 0019): who is ready, the preset, the time left before the
// game is cancelled, and the Ready button. No presence: the server records it but doesn't show it
// (ADR 0018). Spectators see it read-only.
import type { Seat } from '@xesmona/games';
import type { GameSnapshot } from '@xesmona/games/api';
import { formatTimeControl, type ClockSnapshot } from '@xesmona/games/clock';
import { playerName } from '../status';
import { LobbyCountdown } from './LobbyCountdown';

interface ReadyLobbyProps<State> {
  snapshot: GameSnapshot<State>;
  clock: ClockSnapshot;
  skewMs: () => number;
  ready: () => Promise<void>;
  readying: boolean;
  /** What running out of time does in this game. */
  timeoutText: string;
}

export function ReadyLobby<State>({
  snapshot,
  clock,
  skewMs,
  ready,
  readying,
  timeoutText,
}: ReadyLobbyProps<State>) {
  const readySeats = clock.lobby?.ready ?? [];
  const me = snapshot.you;
  const iAmReady = me !== null && readySeats.includes(me);
  const waitingFor = ([0, 1] as const).find((seat) => !readySeats.includes(seat));

  return (
    <section className="bg-tg-surface flex flex-col items-center gap-4 rounded-2xl p-5 text-center">
      <p className="text-lg font-semibold">
        ⏱ Competitive · {formatTimeControl(clock.timeControl)}
      </p>
      <ul className="flex w-full flex-col gap-2">
        {([0, 1] as const satisfies readonly Seat[]).map((seat) => (
          <li key={seat} className="flex items-center justify-between gap-2">
            <span className="truncate">{playerName(snapshot, seat)}</span>
            <span className={readySeats.includes(seat) ? 'font-semibold' : 'text-tg-hint'}>
              {readySeats.includes(seat) ? 'Ready ✓' : 'Not ready yet'}
            </span>
          </li>
        ))}
      </ul>
      {clock.lobby && (
        <p className="text-tg-hint text-sm">
          The game is cancelled if both aren&apos;t ready:{' '}
          <LobbyCountdown deadline={clock.lobby.deadline} skewMs={skewMs} />
        </p>
      )}
      {me !== null && (
        <button
          type="button"
          className="bg-tg-button text-tg-button-text w-full rounded-xl px-4 py-3 text-lg font-semibold disabled:opacity-60"
          disabled={iAmReady || readying}
          onClick={() => void ready()}
        >
          {iAmReady && waitingFor !== undefined
            ? `Waiting for ${playerName(snapshot, waitingFor)}…`
            : readying
              ? 'Sending…'
              : 'Ready'}
        </button>
      )}
      <p className="text-tg-hint text-xs">
        Once both are ready, each player&apos;s clock runs on their turn and doesn&apos;t stop.{' '}
        {timeoutText}
      </p>
    </section>
  );
}
