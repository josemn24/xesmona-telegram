// Sample scenarios for trying the site locally (`?sample=<id>` in development). They never reach
// the production build: only src/data/tournament.ts does.
import type { StartTime, Tournament } from '../../rules/types';

export interface Sample {
  id: string;
  title: string;
  description: string;
  /** The moment the scenario describes: the page's clock while it is shown, and the tests'. */
  now: StartTime;
  tournament: Tournament;
}

/** The made-up players every sample uses. */
export const PLAYERS = [
  { id: 'ada', name: 'Ada' },
  { id: 'bruno', name: 'Bruno' },
  { id: 'carla', name: 'Carla' },
  { id: 'dani', name: 'Dani' },
  { id: 'elena', name: 'Elena' },
  { id: 'fede', name: 'Fede' },
  { id: 'gala', name: 'Gala' },
  { id: 'hugo', name: 'Hugo' },
  { id: 'ines', name: 'Inés' },
  { id: 'javi', name: 'Javi' },
  { id: 'kira', name: 'Kira' },
  { id: 'leo', name: 'Leo' },
  { id: 'marta', name: 'Marta' },
  { id: 'nico', name: 'Nico' },
  { id: 'olga', name: 'Olga' },
  { id: 'pablo', name: 'Pablo' },
] as const;
