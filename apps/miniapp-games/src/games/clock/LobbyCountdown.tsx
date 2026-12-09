// The time left before a competitive lobby is cancelled (ADR 0019): "1:42 left".
import { formatCountdown, serverNow } from './logic';
import { useNow } from './useNow';

export function LobbyCountdown({ deadline, skewMs }: { deadline: number; skewMs: () => number }) {
  const now = useNow(true);
  return (
    <span className="tabular-nums">
      {formatCountdown(deadline - serverNow(now, skewMs()))} left
    </span>
  );
}
