// Drag spike (Phase 4 step A): on-screen event log, so results can be read on a phone.
// Throwaway code, never merged.
import { retrieveLaunchParams, useSignal, viewport } from '@tma.js/sdk-react';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface LogEntry {
  id: number;
  time: string;
  text: string;
  bad?: boolean | undefined;
}

const COUNTERS = [
  'pointercancel',
  'lostpointercapture',
  'dragScroll',
  'pageScroll',
  'visibilitychange',
  'viewport',
  'moves',
] as const;
export type Counter = (typeof COUNTERS)[number];
type Counts = Record<Counter, number>;

const zero = (): Counts =>
  Object.fromEntries(COUNTERS.map((name) => [name, 0])) as unknown as Counts;
const MAX_ENTRIES = 20;
/** Counters that are expected to go up. */
const NEUTRAL = new Set<Counter>(['moves', 'pageScroll']);

export function useSpikeLog() {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [counts, setCounts] = useState<Counts>(zero);
  const nextId = useRef(0);
  // Times are relative to the first event after a clear.
  const start = useRef<number | null>(null);
  // Set by the drag screen, so a scroll during a drag (bad) is told apart from scrolling the
  // page to read the log (fine).
  const dragging = useRef(false);

  const count = useCallback((counter: Counter) => {
    setCounts((current) => ({ ...current, [counter]: current[counter] + 1 }));
  }, []);

  const log = useCallback(
    (text: string, options: { bad?: boolean; counter?: Counter } = {}) => {
      start.current ??= performance.now();
      const time = ((performance.now() - start.current) / 1000).toFixed(2);
      const entry = { id: nextId.current++, time, text, bad: options.bad };
      setEntries((current) => [entry, ...current].slice(0, MAX_ENTRIES));
      if (options.counter) count(options.counter);
    },
    [count],
  );

  const clear = useCallback(() => {
    setEntries([]);
    setCounts(zero());
    start.current = null;
  }, []);

  // Anything that would mean the drag scrolled, hid or resized the Mini App.
  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      if (window.scrollY === lastY) return;
      if (dragging.current)
        log(`window scroll during drag ${lastY} → ${window.scrollY}`, {
          bad: true,
          counter: 'dragScroll',
        });
      else count('pageScroll');
      lastY = window.scrollY;
    };
    const onVisibility = () =>
      log(`visibilitychange: ${document.visibilityState}`, {
        bad: true,
        counter: 'visibilitychange',
      });
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [log, count]);

  const height = useSignal(viewport.height);
  const lastHeight = useRef<number | null>(null);
  useEffect(() => {
    const previous = lastHeight.current;
    lastHeight.current = height;
    if (previous === null || previous === height) return;
    log(`viewport height ${previous} → ${height}`, { counter: 'viewport' });
  }, [height, log]);

  const setDragging = useCallback((value: boolean) => {
    dragging.current = value;
  }, []);

  return { entries, counts, log, count, clear, setDragging };
}

function platform() {
  try {
    const params = retrieveLaunchParams();
    return `${params.tgWebAppPlatform} · Bot API ${params.tgWebAppVersion}`;
  } catch {
    return 'unknown platform';
  }
}

interface EventLogProps {
  entries: LogEntry[];
  counts: Counts;
}

export function EventLog({ entries, counts }: EventLogProps) {
  const height = useSignal(viewport.height);
  const expanded = useSignal(viewport.isExpanded);

  return (
    <section className="bg-tg-secondary rounded-lg p-2 text-left font-mono text-[11px] leading-tight">
      <p className="text-tg-hint">
        {platform()} · viewport {height}px · {expanded ? 'expanded' : 'compact'} ·{' '}
        {navigator.userAgent.match(/(iPhone|iPad|Android|Macintosh|Windows|Linux)/)?.[0] ?? '?'}
      </p>
      <p className="mt-1 flex flex-wrap gap-x-2">
        {COUNTERS.map((name) => (
          <span key={name} className={counts[name] > 0 && !NEUTRAL.has(name) ? 'text-red-500' : ''}>
            {name}={counts[name]}
          </span>
        ))}
      </p>
      <ol className="mt-1 max-h-40 overflow-y-auto">
        {entries.map((entry) => (
          <li key={entry.id} className={entry.bad ? 'text-red-500' : ''}>
            {entry.time}s {entry.text}
          </li>
        ))}
      </ol>
    </section>
  );
}
