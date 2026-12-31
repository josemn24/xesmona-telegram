// How the page writes times, statuses and results, in Spanish (ADR 0021). Pure: the time zone and the current time
// are parameters, so the tests don't depend on the machine's zone or clock.
import type { TieStatus } from '../rules/bracket';
import type { LeagueStatus, MatchStatus } from '../rules/time';
import type { Result } from '../rules/types';

const MINUTE = 60_000;

/** "jue 10 dic, 20:00" in the tournament's time zone. */
export function formatDateTime(ms: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('es-ES', {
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

const WAITING = {
  league: 'Tras la liga',
  dice: 'Pendiente de los dados',
  playoff: 'Pendiente de la repesca',
  ties: 'Pendiente de la ronda anterior',
} as const;

export interface StatusLabel {
  text: string;
  tone: Tone;
}

/** The short label a match or tie shows for its status at `now`. */
export function statusLabel(status: LeagueStatus | TieStatus, now: number): StatusLabel {
  switch (status.kind) {
    case 'waiting':
      return {
        text: WAITING[status.for],
        tone: 'muted',
      };
    case 'unscheduled':
      return { text: 'Fecha por confirmar', tone: 'muted' };
    case 'upcoming':
      return { text: `Empieza dentro de ${formatDuration(status.start - now)}`, tone: 'info' };
    case 'open':
      // A league match's 24 hours are only a recommendation; a tie's are its deadline.
      return 'recommended' in status
        ? { text: 'Abierto', tone: 'live' }
        : { text: `Abierto · quedan ${formatDuration(status.msLeft)}`, tone: 'live' };
    case 'late':
      return { text: 'Pendiente · aún se puede jugar', tone: 'info' };
    case 'overdue':
      return { text: 'Plazo vencido · pendiente de decisión', tone: 'warning' };
    case 'played':
      return { text: 'Jugado', tone: 'done' };
  }
}

/**
 * When a match may be played, or nothing without a date. A tie: "jue 10 dic, 20:00 → vie 11 dic,
 * 20:00". A league match: its start and the recommended limit, or, once late, the league's.
 */
export function formatWindow(
  status: LeagueStatus | MatchStatus | TieStatus,
  timeZone: string,
): string | undefined {
  if (status.kind === 'late') {
    return status.leagueDeadline === undefined
      ? 'hasta que empiecen las eliminatorias'
      : `hasta el ${formatDateTime(status.leagueDeadline, timeZone)}`;
  }
  if ('recommended' in status) {
    const start = formatDateTime(status.start, timeZone);
    return `${start} · recomendado hasta el ${formatDateTime(status.recommended, timeZone)}`;
  }
  if (!('deadline' in status) || status.start === undefined || status.deadline === undefined) {
    return undefined;
  }
  return `${formatDateTime(status.start, timeZone)} → ${formatDateTime(status.deadline, timeZone)}`;
}

/** A league result in words, from the names of both players. */
export function resultText(result: Result, home: string, away: string): string {
  if (result === 'home') return `Ganó ${home}`;
  if (result === 'away') return `Ganó ${away}`;
  if (result === 'draw') return 'Empate';
  if (result.noShow === 'home') return `Ganó ${away} por incomparecencia`;
  if (result.noShow === 'away') return `Ganó ${home} por incomparecencia`;
  return 'No se presentó ninguno · derrota para ambos';
}

/** The winning side of a result, for highlighting a name; undefined for draws and double forfeits. */
export function winningSide(result: Result): 'home' | 'away' | undefined {
  if (result === 'home' || result === 'away') return result;
  if (result === 'draw' || result.noShow === 'both') return undefined;
  return result.noShow === 'home' ? 'away' : 'home';
}
