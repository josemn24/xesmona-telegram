// Sample metrics for the browser in development (`?sample`, App.tsx): the panel can be checked
// with no server and no admin. Not real data.
import type { AdminMetrics } from '@xesmona/games/api';

const weeks = [
  ['2026-09-21', 4],
  ['2026-09-28', 6],
  ['2026-10-05', 5],
  ['2026-10-12', 9],
  ['2026-10-19', 12],
  ['2026-10-26', 0],
  ['2026-11-02', 14],
  ['2026-11-09', 18],
  ['2026-11-16', 17],
  ['2026-11-23', 23],
  ['2026-11-30', 27],
  ['2026-12-07', 21],
] as const;

export const SAMPLE_METRICS: AdminMetrics = {
  period: { days: 30, from: '2026-11-10T09:00:00.000Z', to: '2026-12-10T09:00:00.000Z' },
  totals: {
    activePlayers: { current: 48, previous: 31 },
    activeGroups: { current: 7, previous: 7 },
    gamesStarted: { current: 213, previous: 240 },
    newUsers: { current: 19, previous: 0 },
  },
  byGame: [
    { gameType: 'four-in-a-row', pvp: 61, vsBot: 34 },
    { gameType: 'tic-tac-toe', pvp: 22, vsBot: 41 },
    { gameType: 'fleet', pvp: 28, vsBot: 0 },
    { gameType: 'walls', pvp: 9, vsBot: 6 },
    { gameType: 'dots-and-boxes', pvp: 7, vsBot: 3 },
    { gameType: 'rock-paper-scissors', pvp: 2, vsBot: 0 },
  ],
  origin: { inline: 97, group: 88, private: 28 },
  botLevels: { easy: 31, normal: 38, hard: 15 },
  invitations: { total: 131, joined: 72, vsBot: 37, unanswered: 18, waiting: 4 },
  completion: { finished: 171, expired: 35, playing: 7 },
  competitive: { outcome: 11, flag: 6, cancelled: 3, expired: 1, open: 1 },
  languages: [
    { language: 'es', users: 41 },
    { language: 'en', users: 23 },
    { language: 'ca', users: 9 },
    { language: 'unknown', users: 4 },
    { language: 'pt-br', users: 2 },
  ],
  weeklyPlayers: weeks.map(([week, players]) => ({ week, players })),
};
