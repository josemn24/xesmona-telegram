// The server chooses a shot by trying some with the real rules; clients only replay the saved
// vector (ADRs 0005 and 0022), so this may use any arithmetic.
import { other, type BotLevel, type Seat } from '../engine';
import { applyMove, outcome, roundedShot, team, type State } from './engine';
import { CENTRE, DEFAULTS, radiusAt, type Move, type Point } from './physics';

const radians = Math.PI / 180;

interface Aim {
  powers: readonly number[];
  /** Radians to each side of a rival's centre, for glancing hits. */
  offsets: readonly number[];
}
interface Profile extends Aim {
  /** How many of the shots it compares, picked at random; all of them without it. */
  sample?: number;
  /** For how many of its best shots it looks at the rival's best reply. */
  replies?: number;
  /** The most its aim is off, to either side. */
  error: number;
}
const centred = { powers: [400, 700, 1000], offsets: [0] };
const profiles: Record<BotLevel, Profile> = {
  easy: { ...centred, sample: 16, error: 8 * radians },
  normal: { ...centred, error: 5 * radians },
  hard: {
    powers: [200, 400, 600, 800, 1000],
    offsets: [-0.1, 0, 0.1],
    replies: 8,
    error: 3 * radians,
  },
};
/** The replies Hard expects are fewer than its own shots: there are eight lists of them. */
const REPLY: Aim = { powers: [500, 1000], offsets: [0] };

/** A shot before it is rounded, so the aiming error can turn it. */
interface Plan {
  cap: number;
  direction: number;
  power: number;
}
const toMove = ({ cap, direction, power }: Plan, error = 0): Move =>
  roundedShot(cap, Math.cos(direction + error) * power, Math.sin(direction + error) * power);

const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);

/** Each cap of the seat to shoot, at the centre and at every rival. */
function plans({ caps, turn }: State, { powers, offsets }: Aim): Plan[] {
  const rivals = team(caps, other(turn)).filter((p) => p !== null);
  return team(caps, turn).flatMap((from, cap) => {
    if (!from) return [];
    const directions = [
      angle(from, CENTRE),
      ...rivals.flatMap((to) => offsets.map((offset) => angle(from, to) + offset)),
    ];
    return directions.flatMap((direction) => powers.map((power) => ({ cap, direction, power })));
  });
}

function play(state: State, move: Move): State {
  const result = applyMove(state, state.turn, move);
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

const WIN = 10_000;
const CAP_VALUE = 100;
/** Lost by a cap on the edge, compared with one in the centre. */
const EDGE_COST = 20;
/** Lost by a cap that the next shrink would drop. */
const OUTSIDE_COST = 15;

/** How good a position is for `seat`: the result, then caps, then how safe they are. */
function value(state: State, seat: Seat): number {
  const end = outcome(state);
  if (end) return end === 'draw' ? 0 : end.winner === seat ? WIN : -WIN;
  const radius = radiusAt(state.shots),
    next = radiusAt(state.shots + DEFAULTS.shrinkEvery);
  const worth = (of: Seat) =>
    team(state.caps, of).reduce((sum, p) => {
      if (!p) return sum;
      const d = Math.hypot(p.x - CENTRE.x, p.y - CENTRE.y);
      return sum + CAP_VALUE - (EDGE_COST * d) / radius - (d > next ? OUTSIDE_COST : 0);
    }, 0);
  return worth(seat) - worth(other(seat));
}

/** `count` of `items` at random, or all of them if there are fewer. */
function sample<T>(items: readonly T[], count: number, rng: () => number): T[] {
  const left = [...items];
  const taken: T[] = [];
  while (left.length && taken.length < count)
    taken.push(...left.splice(Math.floor(rng() * left.length), 1));
  return taken;
}

/** The shots with where they lead, best first for whoever shoots. */
function ranked(state: State, options: readonly Plan[]) {
  return options
    .map((plan) => {
      const next = play(state, toMove(plan));
      return { plan, next, score: value(next, state.turn) };
    })
    .sort((a, b) => b.score - a.score);
}

/** What `next` is worth to the seat that just shot, once the rival has answered. */
function afterReply(next: State, score: number): number {
  return outcome(next) ? score : -ranked(next, plans(next, REPLY))[0]!.score;
}

function choose(state: State, profile: Profile, rng: () => number): Plan {
  const all = plans(state, profile);
  const best = ranked(state, profile.sample ? sample(all, profile.sample, rng) : all);
  if (!profile.replies) return best[0]!.plan;
  return best
    .slice(0, profile.replies)
    .map(({ plan, next, score }) => ({ plan, score: afterReply(next, score) }))
    .reduce((a, b) => (b.score > a.score ? b : a)).plan;
}

/** The bot's shot for `seat`, the one to shoot. `rng` is the server's random source. */
export function chooseMove(state: State, seat: Seat, level: BotLevel, rng = Math.random): Move {
  if (state.turn !== seat) throw new Error('Not the bot’s turn');
  const profile = profiles[level];
  const plan = choose(state, profile, rng);
  const move = toMove(plan, (rng() * 2 - 1) * profile.error);
  // A shaky aim may miss, but it doesn't throw the match away.
  return value(play(state, move), seat) === -WIN ? toMove(plan) : move;
}
