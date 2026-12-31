// Pure formatting for the metrics panel: numbers, changes between periods, shares and labels.
import type { AdminMetrics } from '@xesmona/games/api';

const counts = new Intl.NumberFormat('en');

export const formatCount = (n: number) => counts.format(n);

export type Trend = 'up' | 'down' | 'flat';

/** The change from the previous period, rounded to whole percent. */
export function change(current: number, previous: number): { text: string; trend: Trend } {
  if (previous === 0) {
    return current === 0 ? { text: '—', trend: 'flat' } : { text: 'new', trend: 'up' };
  }
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) return { text: '0%', trend: 'flat' };
  return percent > 0
    ? { text: `+${percent}%`, trend: 'up' }
    : { text: `${percent}%`, trend: 'down' };
}

/** `part` as a whole percentage of `total`; `—` when there's nothing to share. */
export function share(part: number, total: number): string {
  if (total <= 0) return '—';
  return `${Math.round((part / total) * 100)}%`;
}

/** Nobody played and no game started in the period. */
export const isEmptyPeriod = (m: AdminMetrics) =>
  m.totals.gamesStarted.current === 0 && m.totals.activePlayers.current === 0;

const weekFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** `2026-12-07` → `7 Dec` (weeks are UTC Mondays). */
export const weekLabel = (week: string) => weekFormat.format(new Date(`${week}T00:00:00Z`));

/** The names the bot uses (apps/bot-games/src/<game>/game.ts), capitalised. */
const GAME_NAMES: Record<string, string> = {
  'tic-tac-toe': 'Tic-tac-toe',
  'four-in-a-row': 'Four in a row',
  walls: 'Walls',
  'wall-race': 'Wall Race',
  'rock-paper-scissors': 'Rock, paper, scissors',
  'dots-and-boxes': 'Dots and boxes',
  fleet: 'Sink the Fleet',
  caps: 'Cap Football',
  'cap-sumo': 'Cap Sumo',
  'cap-golf': 'Cap Golf',
  chess: 'Chess',
  'five-in-a-row': 'Five in a row',
};

export const gameName = (type: string) => GAME_NAMES[type] ?? type;

const languageNames = new Intl.DisplayNames(['en'], { type: 'language' });

/** `es` → `Spanish (es)`; codes Intl doesn't know, and `unknown`, stay as they are. */
export function languageName(code: string): string {
  if (code === 'unknown') return 'Unknown';
  try {
    const name = languageNames.of(code);
    return name && name !== code ? `${name} (${code})` : code;
  } catch {
    return code;
  }
}
