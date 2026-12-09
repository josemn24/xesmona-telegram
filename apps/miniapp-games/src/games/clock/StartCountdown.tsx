// 3‥2‥1 over the board between "both ready" and the first clock (ADR 0019): the server set the
// start 3 s ahead so both players get it whatever Realtime's delay. The overlay takes the taps, so
// the board needs no change; a move sent anyway is refused with `not_started`.
import type { ClockSnapshot } from '@xesmona/games/clock';
import { startCountdown } from './logic';
import { useNow } from './useNow';

export function StartCountdown({ clock, skewMs }: { clock: ClockSnapshot; skewMs: () => number }) {
  const ahead = clock.since !== null && clock.lobby === null && clock.endReason === null;
  const now = useNow(ahead);
  const seconds = ahead ? startCountdown(clock, now, skewMs()) : 0;
  if (seconds === 0) return null;
  return (
    <div
      className="bg-tg-bg/70 absolute inset-0 z-10 flex items-center justify-center rounded-xl"
      role="status"
      aria-live="assertive"
    >
      <span className="text-6xl font-bold tabular-nums">{seconds}</span>
    </div>
  );
}
