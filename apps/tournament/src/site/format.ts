// How the page writes times, statuses and results. Pure: the time zone and the current time
// are parameters, so the tests don't depend on the machine's zone or clock.
import type { TieStatus } from '../rules/bracket';
import type { MatchStatus } from '../rules/time';
import type { Result } from '../rules/types';

const MINUTE = 60_000;

/** "Thu 10 Dec, 20:00" in the tournament's time zone. */
export function formatDateTime(ms: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(ms);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${get('weekday')} ${get('day')} ${get('month')}, ${get('hour')}:${get('minute')}`;
}

/** "2 h 05 min", "45 min", "3 d 4 h": a duration, rounded down to the minute. */
export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / MINUTE));
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  const rest = minutes % 60;
  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
  if (hours > 0) return `${hours} h ${String(rest).padStart(2, '0')} min`;
  return `${rest} min`;
}

export type Tone = 'muted' | 'info' | 'live' | 'warning' | 'done';

export interface StatusLabel {
  text: string;
  tone: Tone;
}

/** The short label a match or tie shows for its status at `now`. */
export function statusLabel(status: MatchStatus | TieStatus, now: number): StatusLabel {
  switch (status.kind) {
    case 'waiting':
      return {
        text: status.for === 'league' ? 'After the league' : 'Waiting for earlier ties',
        tone: 'muted',
      };
    case 'unscheduled':
      return { text: 'Date to be confirmed', tone: 'muted' };
    case 'upcoming':
      return { text: `Starts in ${formatDuration(status.start - now)}`, tone: 'info' };
    case 'open':
      return { text: `Open · ${formatDuration(status.msLeft)} left`, tone: 'live' };
    case 'overdue':
      return { text: 'Deadline passed · awaiting decision', tone: 'warning' };
    case 'played':
      return { text: 'Played', tone: 'done' };
  }
}

/** "Starts Thu 10 Dec, 20:00 · deadline Fri 11 Dec, 20:00", or nothing without a date. */
export function formatWindow(
  status: MatchStatus | TieStatus,
  timeZone: string,
): string | undefined {
  if (!('start' in status) || status.start === undefined || status.deadline === undefined) {
    return undefined;
  }
  return `${formatDateTime(status.start, timeZone)} → ${formatDateTime(status.deadline, timeZone)}`;
}

/** A league result in words, from the names of both players. */
export function resultText(result: Result, home: string, away: string): string {
  if (result === 'home') return `${home} won`;
  if (result === 'away') return `${away} won`;
  if (result === 'draw') return 'Draw';
  if (result.noShow === 'home') return `${away} won by forfeit`;
  if (result.noShow === 'away') return `${home} won by forfeit`;
  return 'Neither showed up · loss for both';
}

/** The winning side of a result, for highlighting a name; undefined for draws and double forfeits. */
export function winningSide(result: Result): 'home' | 'away' | undefined {
  if (result === 'home' || result === 'away') return result;
  if (result === 'draw' || result.noShow === 'both') return undefined;
  return result.noShow === 'home' ? 'away' : 'home';
}
