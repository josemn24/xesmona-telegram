import {
  DEFAULTS,
  HZ,
  TEAM,
  simulate,
  type Move,
  type State,
  type Tuning,
} from '@xesmona/games/caps';
import { DEFAULT_PULL, DEFAULT_EXPONENT } from './aim';

export const profiles = {
  Original: {
    pull: 48,
    exponent: 1,
    capWallBounce: 0.8,
    capCapBounce: 0.8,
    firstHitRetention: 1,
  },
  Control: { pull: 48, exponent: 1, capWallBounce: 0.55, capCapBounce: 0.6, firstHitRetention: 1 },
  Tactical: {
    pull: DEFAULT_PULL,
    exponent: DEFAULT_EXPONENT,
    capWallBounce: DEFAULTS.capWallBounce,
    capCapBounce: DEFAULTS.capCapBounce,
    firstHitRetention: DEFAULTS.firstHitRetention,
  },
  Precision: {
    pull: 72,
    exponent: 1.3,
    capWallBounce: 0.45,
    capCapBounce: 0.5,
    firstHitRetention: 0.6,
  },
};
export type Profile = keyof typeof profiles;
export const profileNames = Object.keys(profiles) as Profile[];

export function measure(state: State, move: Move, tuning: Tuning = DEFAULTS) {
  let ballTravel = 0,
    walls = 0;
  const impact: { speed: number | null } = { speed: null };
  const index = state.turn * TEAM + move.cap;
  const paths = state.caps.map(() => 0);
  let previous = { caps: state.caps, ball: state.ball };
  const result = simulate(
    state,
    { ...move, seat: state.turn },
    tuning,
    (frame) => {
      frame.caps.forEach((point, i) => {
        const from = previous.caps[i]!;
        paths[i] = paths[i]! + Math.hypot(point.x - from.x, point.y - from.y);
      });
      ballTravel += Math.hypot(frame.ball.x - previous.ball.x, frame.ball.y - previous.ball.y);
      previous = frame;
    },
    {
      capWall: () => walls++,
      firstHit: (value) => {
        impact.speed = value;
      },
    },
  );
  return {
    capTravel: paths[index]!,
    ballTravel,
    walls,
    speed: impact.speed,
    moved: paths.filter((d) => d >= 1).length,
    seconds: result.steps / HZ,
    goal: result.goal,
    end: result.end,
  };
}
