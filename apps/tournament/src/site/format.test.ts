import { describe, expect, it } from 'vitest';
import {
  formatDateTime,
  formatDuration,
  formatWindow,
  resultText,
  statusLabel,
  winningSide,
} from './format';

const HOUR = 3_600_000;
const MADRID = 'Europe/Madrid';
const start = Date.parse('2026-12-10T20:00:00+01:00');

describe('formatDateTime', () => {
  it('writes the time in Madrid, whatever the instant was written in', () => {
    expect(formatDateTime(start, MADRID)).toBe('jue 10 dic, 20:00');
    expect(formatDateTime(Date.parse('2026-12-10T19:00:00Z'), MADRID)).toBe('jue 10 dic, 20:00');
    expect(formatDateTime(Date.parse('2027-07-01T07:05:00Z'), MADRID)).toBe('jue 1 jul, 09:05');
  });
});

describe('formatDuration', () => {
  it('rounds down to the minute', () => {
    expect(formatDuration(45 * 60_000 + 59_000)).toBe('45 min');
    expect(formatDuration(2 * HOUR + 5 * 60_000)).toBe('2 h 05 min');
    expect(formatDuration(3 * 24 * HOUR + 4 * HOUR)).toBe('3 d 4 h');
    expect(formatDuration(2 * 24 * HOUR)).toBe('2 d');
    expect(formatDuration(-5)).toBe('0 min');
  });
});

describe('statusLabel', () => {
  it('labels every status', () => {
    const deadline = start + 24 * HOUR;
    expect(statusLabel({ kind: 'unscheduled' }, 0)).toEqual({
      text: 'Fecha por confirmar',
      tone: 'muted',
    });
    expect(statusLabel({ kind: 'upcoming', start, deadline }, start - 90 * 60_000)).toEqual({
      text: 'Empieza dentro de 1 h 30 min',
      tone: 'info',
    });
    expect(statusLabel({ kind: 'open', start, deadline, msLeft: 5 * HOUR }, start)).toEqual({
      text: 'Abierto · quedan 5 h 00 min',
      tone: 'live',
    });
    expect(
      statusLabel({ kind: 'open', start, recommended: deadline, msLeft: HOUR }, start).text,
    ).toBe('Abierto');
    expect(statusLabel({ kind: 'late', start }, deadline).text).toBe(
      'Pendiente · aún se puede jugar',
    );
    expect(statusLabel({ kind: 'waiting', for: 'dice' }, 0).text).toBe('Pendiente de los dados');
    expect(statusLabel({ kind: 'waiting', for: 'playoff' }, 0).text).toBe(
      'Pendiente de la repesca',
    );
    expect(statusLabel({ kind: 'overdue', start, deadline }, deadline).tone).toBe('warning');
    expect(statusLabel({ kind: 'played' }, 0)).toEqual({ text: 'Jugado', tone: 'done' });
    expect(statusLabel({ kind: 'waiting', for: 'ties' }, 0).text).toBe(
      'Pendiente de la ronda anterior',
    );
    expect(statusLabel({ kind: 'waiting', for: 'league' }, 0).text).toBe('Tras la liga');
  });
});

describe('formatWindow', () => {
  it('shows the start and the deadline, or nothing without a date', () => {
    expect(formatWindow({ kind: 'upcoming', start, deadline: start + 24 * HOUR }, MADRID)).toBe(
      'jue 10 dic, 20:00 → vie 11 dic, 20:00',
    );
    expect(formatWindow({ kind: 'unscheduled' }, MADRID)).toBeUndefined();
    expect(formatWindow({ kind: 'played' }, MADRID)).toBeUndefined();
  });
});

describe('formatWindow for the league', () => {
  it('shows the recommended limit, then the closing date', () => {
    const recommended = start + 24 * HOUR;
    expect(formatWindow({ kind: 'upcoming', start, recommended }, MADRID)).toBe(
      'jue 10 dic, 20:00 · recomendado hasta el vie 11 dic, 20:00',
    );
    expect(formatWindow({ kind: 'late', start, leagueDeadline: recommended }, MADRID)).toBe(
      'hasta el vie 11 dic, 20:00',
    );
    expect(formatWindow({ kind: 'late', start }, MADRID)).toBe(
      'hasta que empiecen las eliminatorias',
    );
  });
});

describe('results', () => {
  it('puts every result in words', () => {
    expect(resultText('home', 'Ada', 'Leo')).toBe('Ganó Ada');
    expect(resultText('away', 'Ada', 'Leo')).toBe('Ganó Leo');
    expect(resultText('draw', 'Ada', 'Leo')).toBe('Empate');
    expect(resultText({ noShow: 'home' }, 'Ada', 'Leo')).toBe('Ganó Leo por incomparecencia');
    expect(resultText({ noShow: 'away' }, 'Ada', 'Leo')).toBe('Ganó Ada por incomparecencia');
    expect(resultText({ noShow: 'both' }, 'Ada', 'Leo')).toMatch(/derrota para ambos/);
  });

  it('knows the winning side', () => {
    expect(winningSide('home')).toBe('home');
    expect(winningSide('draw')).toBeUndefined();
    expect(winningSide({ noShow: 'home' })).toBe('away');
    expect(winningSide({ noShow: 'both' })).toBeUndefined();
  });
});
