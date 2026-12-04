// Bot opponent (ADR 0005): a single level that plays uniformly at random. Random is optimal in a
// single throw, and the bot never looks at the state, so it can't use the human's hand even
// though it replies right after it in the same save (ADR 0014).
import { pick, type BotLevel } from '../engine';
import { HANDS, type Hand, type Seat, type State } from './engine';

export function chooseMove(
  _state: State,
  _seat: Seat,
  _level: BotLevel,
  rng: () => number = Math.random,
): Hand {
  return pick(HANDS, rng);
}
