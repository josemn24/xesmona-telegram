// The shots and bot games behind the recordings in `recordings/`, which hold what Cap Football's
// physics and bot do today (docs/plans/cap-football-safety-net.md). Everything comes from fixed
// seeds. The shots use only the arithmetic of ADR 0022, so every machine makes the same ones.
import { createHash } from 'node:crypto';
import { BOT_LEVELS, type Seat } from '@xesmona/games';
import {
  BALL,
  CAP,
  FORMATION_IDS,
  HEIGHT,
  KICKOFF_VARIATION,
  POST,
  POSTS,
  TEAM,
  WIDTH,
  caps,
  initialState,
  layout,
  simulate,
  type Point,
  type Position,
  type Shot,
} from '@xesmona/games/caps';

export interface RecordedShot {
  before: Position;
  shot: Shot;
}

/** Park–Miller, as the engine draws its kick-offs: exact integers. */
function integers(seed: number) {
  return (limit: number) => (seed = (seed * 16807) % 2147483647) % limit;
}

/** A shot along `x`, `y`, whatever their length, with `power` as its strength. */
function towards(x: number, y: number, power: number) {
  const length = Math.sqrt(x * x + y * y) || 1;
  return { dx: Math.round((x / length) * power), dy: Math.round((y / length) * power) };
}

const SEQUENCES = 200;
const SEQUENCE_SHOTS = 20;

/**
 * Sequences of shots from every pair of formations: two in three near the ball, the rest anywhere.
 * They are short so that one difference doesn't spread to every later shot.
 */
export function* openPlay(): Generator<RecordedShot> {
  const next = integers(4242);
  const offset = () => next(2 * KICKOFF_VARIATION + 1) - KICKOFF_VARIATION;
  for (let i = 0; i < SEQUENCES; i++) {
    const blue = FORMATION_IDS[i % 4]!,
      orange = FORMATION_IDS[Math.floor(i / 4) % 4]!;
    let before = layout([blue, orange], offset);
    for (let j = 0; j < SEQUENCE_SHOTS; j++) {
      const seat = (j % 2) as Seat;
      const cap = next(TEAM);
      const { x, y } = before.caps[seat * TEAM + cap]!;
      const { ball } = before;
      const aimed = next(3) > 0;
      const dx = aimed ? ball.x - x + next(61) - 30 : next(2001) - 1000;
      const dy = aimed ? ball.y - y + next(61) - 30 : next(2001) - 1000;
      const shot = { seat, cap, ...towards(dx, dy, 40 + next(950)) };
      yield { before, shot };
      const { end, goal } = simulate(before, shot);
      before = goal === null ? end : layout([blue, orange]);
    }
  }
}

const CROWDED = 1000;
/** Enough tries to place eleven pieces in most boxes; a box that is too tight is dropped. */
const PLACE_TRIES = 3000;

/**
 * Every piece packed against a wall, a corner or a goal mouth, and a shot into the middle: the
 * boards where separating the pieces at rest has the most to do.
 */
export function* crowded(): Generator<RecordedShot> {
  const next = integers(99);
  for (let made = 0; made < CROWDED;) {
    const width = 230 + next(120),
      height = 230 + next(120);
    const left = [0, WIDTH - width, Math.floor((WIDTH - width) / 2)][next(3)]!;
    const top = [0, HEIGHT - height][next(2)]!;
    const pieces: (Point & { radius: number })[] = [];
    for (let i = 0; i < PLACE_TRIES && pieces.length < 2 * TEAM + 1; i++) {
      const radius = pieces.length < 2 * TEAM ? CAP : BALL;
      const piece = { x: left + next(width + 1), y: top + next(height + 1), radius };
      if (fits(piece, pieces)) pieces.push(piece);
    }
    if (pieces.length < 2 * TEAM + 1) continue;
    const points = pieces.map(({ x, y }) => ({ x, y }));
    const before = { caps: points.slice(0, 2 * TEAM), ball: points[2 * TEAM]! };
    const seat = next(2) as Seat;
    const cap = next(TEAM);
    const { x, y } = before.caps[seat * TEAM + cap]!;
    const aim = towards(left + width / 2 - x, top + height / 2 - y, 100 + next(890));
    yield { before, shot: { seat, cap, ...aim } };
    made++;
  }
}

function fits(piece: Point & { radius: number }, others: (Point & { radius: number })[]) {
  const { x, y, radius } = piece;
  if (x < radius || x > WIDTH - radius || y < radius || y > HEIGHT - radius) return false;
  const posts = POSTS.map((post) => ({ ...post, radius: POST }));
  return [...posts, ...others].every((other) => {
    const dx = x - other.x,
      dy = y - other.y,
      gap = radius + other.radius;
    return dx * dx + dy * dy >= gap * gap;
  });
}

/**
 * What a shot does, in a line: its steps, who scored and when, and a checksum of the exact position
 * of every piece at every step and at the end.
 */
export function shotLine({ before, shot }: RecordedShot): string {
  const values: number[] = [];
  const add = (position: Position) => {
    // Adding 0 turns −0 into 0: the same place.
    for (const { x, y } of [...position.caps, position.ball]) values.push(x + 0, y + 0);
  };
  const { end, steps, goal, goalStep } = simulate(before, shot, undefined, add);
  add(end);
  const checksum = createHash('sha256').update(new Float64Array(values)).digest('hex').slice(0, 12);
  return `${steps} ${goal ?? '-'} ${goalStep ?? '-'} ${checksum}`;
}

const BOT_GAMES = 10;

/** Games of the bot against itself, a line per shot and one with the score, at every level. */
export function* botGames(): Generator<string> {
  for (const level of BOT_LEVELS) {
    for (let game = 0; game < BOT_GAMES; game++) {
      const next = integers(7001 + game);
      const rng = () => next(2147483647) / 2147483647;
      let state = initialState((game % 2) as Seat, undefined, 1000 + game);
      while (!caps.outcome(state)) {
        const { turn } = state;
        const move = caps.chooseMove(state, turn, level, rng);
        yield `${level} ${game} ${turn} ${Object.values(caps.encodeMove(move)).join(' ')}`;
        const result = caps.applyMove(state, turn, move);
        if (!result.ok) throw new Error(result.reason);
        state = result.state;
      }
      yield `${level} ${game} ends ${state.score.join('-')} in ${state.shots}`;
    }
  }
}
