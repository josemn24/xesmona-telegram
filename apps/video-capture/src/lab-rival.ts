// A simple opponent for one person in the Lab. Not the game's bot (docs/plans/cap-golf.md, part E):
// it only looks for the way to the hole, one shot ahead, and aims like a person.
import {
  HEIGHT,
  HOLES,
  WIDTH,
  canRest,
  roundedShot,
  simulate,
  teeFor,
  type Move,
  type Point,
  type State,
} from '@xesmona/games/cap-golf';

const STEP = 20;
const keyOf = (x: number, y: number) => y * WIDTH + x;

/** How far the hole is from every place on the grid, going round walls and water. */
const maps = HOLES.map((hole) => {
  const far = new Map<number, number>();
  const queue: Point[] = [];
  const visit = (x: number, y: number, distance: number) => {
    if (far.has(keyOf(x, y)) || !canRest({ x, y }, hole)) return;
    far.set(keyOf(x, y), distance);
    queue.push({ x, y });
  };
  for (let x = 0; x <= WIDTH; x += STEP)
    for (let y = 0; y <= HEIGHT; y += STEP)
      if (Math.hypot(x - hole.cup.x, y - hole.cup.y) <= 70) visit(x, y, 60);
  for (const { x, y } of queue) {
    const next = far.get(keyOf(x, y))! + STEP;
    for (const [dx, dy] of [
      [STEP, 0],
      [-STEP, 0],
      [0, STEP],
      [0, -STEP],
    ] as const)
      visit(x + dx, y + dy, next);
  }
  return far;
});
const farFrom = (hole: number, { x, y }: Point) =>
  maps[hole]!.get(keyOf(Math.round(x / STEP) * STEP, Math.round(y / STEP) * STEP)) ?? 2000;

/** Roughly normal, with a standard deviation of 1. */
const gaussian = () => {
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += Math.random();
  return (sum - 3) / 0.707;
};
/** About 4° and 8% off. */
const aimed = (angle: number, power: number): Move => {
  const a = angle + gaussian() * 0.07,
    p = Math.min(1000, Math.max(40, power * (1 + gaussian() * 0.08)));
  return roundedShot(Math.cos(a) * p, Math.sin(a) * p);
};

export function rivalShot({ hole, caps, turn }: State): Move {
  const board = HOLES[hole]!;
  const from = caps[turn] ?? teeFor(board, caps[turn === 0 ? 1 : 0]);
  const left = (move: Move) => {
    const { end, drops } = simulate(board, caps, { seat: turn, ...move });
    if (drops.some((d) => d.seat === turn && d.into === 'hole')) return 0;
    return farFrom(hole, end[turn] ?? from);
  };
  const tries: { angle: number; power: number; left: number }[] = [];
  for (let i = 0; i < 48; i++) {
    const angle = (i * Math.PI) / 24;
    for (const power of [150, 300, 450, 650, 1000]) {
      const move = roundedShot(Math.cos(angle) * power, Math.sin(angle) * power);
      tries.push({ angle, power, left: left(move) });
    }
  }
  // Of the best, the one that forgives most.
  const [best] = tries
    .sort((a, b) => a.left - b.left)
    .slice(0, 12)
    .map(({ angle, power }) => {
      let sum = 0;
      for (let i = 0; i < 8; i++) sum += left(aimed(angle, power));
      return { angle, power, sum };
    })
    .sort((a, b) => a.sum - b.sum);
  return aimed(best!.angle, best!.power);
}
