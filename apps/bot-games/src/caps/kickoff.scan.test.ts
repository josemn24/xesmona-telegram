// Kick-off stress scan (ADR 0023, point 8). Run separately from CI with CAPS_BALANCE=1; it takes a
// few minutes. It looks for direct goals from kick-off at the 470 limit for every formation pair:
// every cap, rays around the ball, contact points towards goal targets and random shots, plus a
// sweep of straight central shots. It reports the ball's deepest rest position, so a change to
// formations or physics that brings the ball closer to the line shows up.
import {
  FORMATION_IDS,
  KICKOFF_MAX_SHOT,
  KICKOFF_VARIATION,
  TEAM,
  layout,
  roundedShot,
  simulate,
  type FormationId,
  type Position,
} from '@xesmona/games/caps';
import { expect, it } from 'vitest';

const SAMPLES = 100;
const power = KICKOFF_MAX_SHOT;

function stream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

interface Scan {
  shots: number;
  goals: number;
  /** The smallest y the ball rests at: seat 1's goal line is y = 0. */
  deepest: number;
}

function shoot(scan: Scan, board: Position, cap: number, x: number, y: number) {
  const move = roundedShot(cap, x, y, power);
  const result = simulate(board, { seat: 0, ...move });
  scan.shots++;
  if (result.goal === 0) scan.goals++;
  else if (result.goal === null) scan.deepest = Math.min(scan.deepest, result.end.ball.y);
}

// Seat 0 kicks off upwards with `attacker`, against `defender`.
function scan(attacker: FormationId, defender: FormationId): Scan {
  const result: Scan = { shots: 0, goals: 0, deepest: Infinity };
  const rng = stream(
    0x5ca7 + FORMATION_IDS.indexOf(attacker) * 7 + FORMATION_IDS.indexOf(defender),
  );
  const offset = () => Math.floor(rng() * (2 * KICKOFF_VARIATION + 1)) - KICKOFF_VARIATION;
  for (let s = 0; s < SAMPLES; s++) {
    const board = layout([attacker, defender], offset);
    for (let cap = 0; cap < TEAM; cap++) {
      const c = board.caps[cap]!;
      const toBall = Math.atan2(500 - c.y, 300 - c.x);
      const spread = Math.asin(Math.min(1, 50 / Math.hypot(500 - c.y, 300 - c.x)));
      for (let j = -20; j <= 20; j++) {
        const a = toBall + ((j + rng() - 0.5) * spread) / 20;
        shoot(result, board, cap, Math.cos(a) * power, Math.sin(a) * power);
      }
      // Hit the ball towards points across the goal and off each side wall.
      for (const gx of [214, 240, 270, 300, 330, 360, 386, -264, 864]) {
        const t = Math.atan2(-500, gx - 300);
        const a = Math.atan2(500 - 50 * Math.sin(t) - c.y, 300 - 50 * Math.cos(t) - c.x);
        shoot(result, board, cap, Math.cos(a) * power, Math.sin(a) * power);
      }
      for (let j = 0; j < 9; j++) {
        const a = rng() * 2 * Math.PI,
          p = 100 + rng() * (power - 100);
        shoot(result, board, cap, Math.cos(a) * p, Math.sin(a) * p);
      }
    }
  }
  return result;
}

// Straight shots by a central forward (cap 4), with the central depths varied.
function sweep(attacker: FormationId, defender: FormationId): Scan {
  const result: Scan = { shots: 0, goals: 0, deepest: Infinity };
  for (let k = -KICKOFF_VARIATION; k <= KICKOFF_VARIATION; k += 2)
    for (let l = -KICKOFF_VARIATION; l <= KICKOFF_VARIATION; l += 2) {
      const draws = [0, 0, k, l];
      const board = layout([attacker, defender], () => draws.shift()!);
      for (let dx = -85; dx <= 85; dx += 2)
        shoot(result, board, 4, dx, -Math.sqrt(power * power - dx * dx));
    }
  return result;
}

it.runIf(process.env.CAPS_BALANCE === '1')(
  'finds no direct goal from kick-off for any formation pair',
  () => {
    const rows = [];
    for (const attacker of FORMATION_IDS)
      for (const defender of FORMATION_IDS) {
        const r = scan(attacker, defender);
        rows.push({ attacker, defender, kind: 'scan', ...r });
        expect.soft(r.goals, `${attacker} against ${defender}`).toBe(0);
      }
    // Balanced has no central forward; the other three do.
    for (const attacker of FORMATION_IDS.filter((id) => id !== 'balanced'))
      for (const defender of FORMATION_IDS) {
        const r = sweep(attacker, defender);
        rows.push({ attacker, defender, kind: 'sweep', ...r });
        expect.soft(r.goals, `${attacker} sweep against ${defender}`).toBe(0);
      }
    console.table(rows);
  },
  900_000,
);
