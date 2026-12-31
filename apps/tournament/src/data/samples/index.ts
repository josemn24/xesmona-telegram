import { sample as beforeStart } from './before-start';
import { sample as finished } from './finished';
import { sample as leagueDone } from './league-done';
import { sample as midLeague } from './mid-league';
import { sample as playoff } from './playoff';
import type { Sample } from './sample';

export type { Sample } from './sample';

/** The scenarios, in the tournament's order. */
export const SAMPLES: readonly Sample[] = [beforeStart, midLeague, playoff, leagueDone, finished];
