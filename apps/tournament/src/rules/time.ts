// Start times, deadlines and statuses (ADR 0021, section 2). The current time is always a
// parameter: nothing here reads the clock.
import type { Match, Round, StartTime, Tournament } from './types';

export const HOUR = 60 * 60 * 1000;

/**
 * A match's start time: its own if it was moved, else its round's. Undefined when neither has
 * one yet ("date to be confirmed").
 */
export function startOf(
  match: Pick<Match, 'round' | 'start'>,
  rounds: readonly Round[],
): StartTime | undefined {
  return match.start ?? rounds.find((round) => round.number === match.round)?.start;
}

export function toMillis(start: StartTime): number {
  const ms = Date.parse(start);
  if (Number.isNaN(ms)) throw new Error(`not a valid start time: ${start}`);
  return ms;
}

export type MatchStatus =
  | { kind: 'unscheduled' }
  | { kind: 'upcoming'; start: number; deadline: number }
  | { kind: 'open'; start: number; deadline: number; msLeft: number }
  | { kind: 'overdue'; start: number; deadline: number }
  | { kind: 'played'; start?: number; deadline?: number };

/**
 * Where a league match stands. Its 24 hours are a recommendation: after them it is `late` but
 * may still be played until the league closes, and only then is it `overdue`.
 */
export type LeagueStatus =
  | { kind: 'unscheduled' }
  | { kind: 'upcoming'; start: number; recommended: number }
  | { kind: 'open'; start: number; recommended: number; msLeft: number }
  | { kind: 'late'; start: number; leagueDeadline?: number }
  | { kind: 'overdue'; start: number; deadline: number }
  | { kind: 'played'; start?: number };

/** When the league closes: its own deadline, else the start of the quarter-finals. */
export function leagueDeadlineOf(
  tournament: Pick<Tournament, 'leagueDeadline' | 'knockout'>,
): number | undefined {
  const deadline = tournament.leagueDeadline ?? tournament.knockout.stages.quarter.start;
  return deadline === undefined ? undefined : toMillis(deadline);
}

/** Where a league match stands at `now`; `leagueDeadline` is undefined while not decided. */
export function leagueStatus(
  start: StartTime | undefined,
  played: boolean,
  now: number,
  windowHours: number,
  leagueDeadline: number | undefined,
): LeagueStatus {
  if (start === undefined) return { kind: played ? 'played' : 'unscheduled' };
  const from = toMillis(start);
  if (played) return { kind: 'played', start: from };
  const recommended = Math.min(from + windowHours * HOUR, leagueDeadline ?? Infinity);
  if (now < from) return { kind: 'upcoming', start: from, recommended };
  if (leagueDeadline !== undefined && now >= leagueDeadline) {
    return { kind: 'overdue', start: from, deadline: leagueDeadline };
  }
  if (now < recommended) {
    return { kind: 'open', start: from, recommended, msLeft: recommended - now };
  }
  return { kind: 'late', start: from, ...(leagueDeadline !== undefined && { leagueDeadline }) };
}

/**
 * Where a knockout tie stands at `now`: no date yet, not started, open (with the time left), past its
 * deadline without a result, or played. The deadline counts from the current start time, so
 * moving a match moves its deadline.
 */
export function matchStatus(
  start: StartTime | undefined,
  played: boolean,
  now: number,
  windowHours: number,
): MatchStatus {
  if (start === undefined) return played ? { kind: 'played' } : { kind: 'unscheduled' };
  const from = toMillis(start);
  const deadline = from + windowHours * HOUR;
  if (played) return { kind: 'played', start: from, deadline };
  if (now < from) return { kind: 'upcoming', start: from, deadline };
  if (now < deadline) return { kind: 'open', start: from, deadline, msLeft: deadline - now };
  return { kind: 'overdue', start: from, deadline };
}

/** The offset from UTC of `timeZone` at an instant, in minutes (Madrid: 60 or 120). */
export function offsetMinutes(instant: number, timeZone: string): number {
  const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(instant)
    .find((part) => part.type === 'timeZoneName')?.value;
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name ?? '');
  if (!match) return 0; // "GMT" alone
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** A local date and time in `timeZone` as a start time with its offset. */
export function zonedStart(date: string, time: string, timeZone: string): StartTime {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    throw new Error(`expected YYYY-MM-DD and HH:MM, got ${date} ${time}`);
  }
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  // The offset at the guessed instant, then again at the corrected one (around DST changes).
  let offset = offsetMinutes(asUtc, timeZone);
  offset = offsetMinutes(asUtc - offset * 60_000, timeZone);
  return `${date}T${time}:00${formatOffset(offset)}`;
}

export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/**
 * A first proposal of start times, one per round: every listed weekday from `from` on, at
 * `time` in `timeZone`. The organiser edits them in the data file afterwards.
 */
export function proposeStarts(options: {
  from: string;
  time: string;
  weekdays: readonly Weekday[];
  count: number;
  timeZone: string;
}): StartTime[] {
  const { from, time, weekdays, count, timeZone } = options;
  if (weekdays.length === 0) throw new Error('at least one weekday is needed');
  const starts: StartTime[] = [];
  // Calendar dates, walked at noon UTC so the date never slips.
  for (let day = Date.parse(`${from}T12:00:00Z`); starts.length < count; day += 24 * HOUR) {
    const date = new Date(day);
    if (weekdays.includes(WEEKDAYS[date.getUTCDay()]!)) {
      starts.push(zonedStart(date.toISOString().slice(0, 10), time, timeZone));
    }
  }
  return starts;
}
