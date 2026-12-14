// Inputs are shared by Node and the development-only WebView check. A few tests
// move unused players off the line of fire to isolate one specific collision.
import { mirror, MAX_SHOT, MIN_SHOT, type Position, type Shot } from './physics';

// Freeze the original collision scenarios independently of match formations.
export function referenceBoard(): Position {
  const team = [
    { x: 300, y: 928 },
    { x: 142, y: 775 },
    { x: 458, y: 775 },
    { x: 192, y: 606 },
    { x: 408, y: 606 },
  ];
  return { caps: [...team, ...team.map(mirror)], ball: { x: 300, y: 500 } };
}
function corridor(x: number, ballY: number, capY: number): Position {
  const { caps } = referenceBoard();
  caps[0] = { x, y: capY };
  caps[5] = { x: 60, y: 72 };
  return { caps, ball: { x, y: ballY } };
}
function chain() {
  const p = corridor(300, 250, 800);
  for (let i = 1; i <= 4; i++) p.caps[i] = { x: 300, y: 800 - i * 105 };
  return p;
}
function across() {
  const p = corridor(208, 35, 119);
  p.caps[0] = { x: 222, y: 119 };
  return p;
}
function example(
  name: string,
  cap: number,
  dx: number,
  dy: number,
  before = referenceBoard(),
  seat: 0 | 1 = 0,
) {
  const shot: Shot = { cap, dx, dy, seat };
  return { name, before, shot };
}
export const examples = [
  example('weakest', 1, MIN_SHOT, 0),
  example('strongest', 3, 0, -MAX_SHOT),
  example('diagonal', 4, -621, -712),
  example('corner', 1, -480, 877),
  example('glancing', 3, 494, -576),
  example('head on', 0, 0, -320, corridor(300, 500, 680)),
  example('chain', 0, 0, -950, chain()),
  example('left post', 0, 0, -510, corridor(211, 120, 250)),
  example('right post', 0, 0, -510, corridor(389, 120, 250)),
  example('goal', 0, 0, -720, corridor(300, 120, 250)),
  example('on the line', 2, MIN_SHOT, 0, corridor(300, -12, 250)),
  example('other seat', 3, -479, 545, referenceBoard(), 1),
  example('both posts', 0, -124, -700, across()),
];
