import {
  HOLES,
  RECENT,
  SHOT_LIMIT,
  applyMove,
  initialState,
  outcome,
  type State,
} from '@xesmona/games/cap-golf';
import { describe, expect, it } from 'vitest';
import { enter, open, playback, type Snapshot } from './playback';

const snapshot = (state: State, version: number, fields: Partial<Snapshot> = {}): Snapshot => ({
  id: 'game',
  gameType: 'cap-golf',
  round: 0,
  version,
  mode: 'pvp',
  result: null,
  status: 'playing',
  clock: null,
  botLevel: null,
  players: [],
  you: 0,
  winnerSeat: null,
  state,
  ...fields,
});
const vsBot: Partial<Snapshot> = {
  mode: 'vs_bot',
  botLevel: 'hard',
  players: [
    { seat: 0, kind: 'human', displayName: 'Ada' },
    { seat: 1, kind: 'bot', displayName: 'Bot' },
  ],
};
function shoot(state: State, dx = 32, dy = 0): State {
  const result = applyMove(state, state.turn, { dx, dy });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
/** Every state from `state`, the last one after `count` small shots. */
function several(state: State, count: number) {
  const states = [state];
  for (let i = 0; i < count; i++) states.push(shoot(states.at(-1)!));
  return states;
}
/** Straight below the first hole's cup: 500 up holes it. */
const near = { x: 430, y: 350 };
const start: State = { ...initialState(0), caps: [near, null] };
const holed = shoot(start, 0, -500);
const began = playback(open(snapshot(start, 1, vsBot)), {
  type: 'prediction',
  snapshot: snapshot(holed, 1, vsBot),
});
type View = typeof began;
/** Plays the queue out and returns every state it shows. */
function playOut(view: View) {
  const shown = [];
  while (view.queue.length) {
    view = playback(view, { type: 'complete', shot: view.queue[0]!.shot });
    shown.push(view.shown);
  }
  return shown;
}

describe('several shots in one save', () => {
  // The person holes; the bot takes all its shots and starts the next hole.
  const bots = several(holed, SHOT_LIMIT + 1);
  const saved = snapshot(structuredClone(bots.at(-1)!), 2, vsBot);

  it('plays the longest one, shot by shot, into the next hole', () => {
    expect(holed).toMatchObject({ finished: [true, false], turn: 1 });
    expect(saved.state).toMatchObject({ hole: 1, turn: 0 });
    const view = playback(began, { type: 'confirmed', snapshot: saved });
    expect(view.queue).toHaveLength(RECENT);
    // Mine goes on where it was.
    expect(view.queue[0]).toBe(began.queue[0]);
    expect(view.queue.map((c) => c.bot)).toEqual([false, ...Array(SHOT_LIMIT + 1).fill(true)]);
    expect(view.queue.map((c) => c.shot.hole)).toEqual([...Array(SHOT_LIMIT + 1).fill(0), 1]);
    const shown = playOut(view);
    // The score goes up one shot at a time.
    expect(shown.map((s) => s.state)).toEqual(bots);
    expect(shown.at(-1)).toBe(saved);
  });

  it('plays only the bot’s if mine had ended', () => {
    const done = playback(began, { type: 'complete', shot: began.queue[0]!.shot });
    const view = playback(done, { type: 'confirmed', snapshot: saved });
    expect(view.queue).toHaveLength(SHOT_LIMIT + 1);
    expect(playOut(view).at(-1)).toBe(saved);
  });

  it('plays them once if they come in two updates, in any order', () => {
    const half = snapshot(structuredClone(holed), 2, vsBot),
      all = { ...saved, version: 3 };
    for (const updates of [
      [half, all],
      [all, half],
    ]) {
      let view = began;
      for (const update of updates) view = playback(view, { type: 'confirmed', snapshot: update });
      expect(playOut(view).map((s) => s.state)).toEqual(bots);
    }
  });

  it('shows no result before the last shot', () => {
    const last = HOLES.length - 1;
    const alone: State = {
      ...initialState(0),
      hole: last,
      finished: [true, false],
      turn: 1,
      strokes: [
        [2, 3, 2],
        [2, 3, 5],
      ],
    };
    const states = several(alone, 3);
    expect(outcome(states.at(-1)!)).toEqual({ winner: 0 });
    const end = snapshot(states.at(-1)!, 9, {
      ...vsBot,
      status: 'finished',
      result: 'win',
      winnerSeat: 0,
    });
    const view = playback(open(snapshot(alone, 8, vsBot)), { type: 'confirmed', snapshot: end });
    expect(playOut(view).map((s) => [s.status, s.winnerSeat])).toEqual([
      ['playing', null],
      ['playing', null],
      ['finished', 0],
    ]);
  });
});

describe('between two people', () => {
  const states = several(initialState(0), RECENT + 3);

  it('plays the shots of missed updates that are still saved, and jumps over more', () => {
    const now = open(snapshot(states[1]!, 2));
    const some = snapshot(states[4]!, 5);
    expect(playback(now, { type: 'confirmed', snapshot: some }).queue).toHaveLength(3);
    const many = snapshot(states[RECENT + 2]!, RECENT + 3);
    expect(playback(now, { type: 'confirmed', snapshot: many })).toEqual(open(many));
  });

  it('jumps to a board that the saved shots don’t lead to', () => {
    const now = open(snapshot(states[1]!, 2));
    const other = several(shoot(initialState(0), 0, -300), 1).at(-1)!;
    const next = snapshot(other, 3);
    expect(playback(now, { type: 'confirmed', snapshot: next })).toEqual(open(next));
  });

  it('takes the server’s answer to my shot without starting it again', () => {
    const mine = playback(open(snapshot(states[0]!, 1)), {
      type: 'prediction',
      snapshot: snapshot(states[1]!, 1),
    });
    const confirmed = snapshot(structuredClone(states[1]!), 2);
    const view = playback(mine, { type: 'confirmed', snapshot: confirmed });
    expect(view.queue).toEqual([{ ...mine.queue[0], target: confirmed }]);
    expect(view.queue[0]!.shot).toBe(mine.queue[0]!.shot);
  });
});

it('plays the first shot of a round the bot starts', () => {
  const opened = snapshot(shoot(initialState(1), 0, -400), 5, { ...vsBot, round: 1 });
  const view = enter(opened);
  expect(view.shown.state).toEqual(initialState(1));
  expect(view.queue).toMatchObject([{ bot: true, opening: true }]);
  expect(playOut(view)).toEqual([opened]);
  // A person's first shot has been seen.
  const mine = snapshot(shoot(initialState(0)), 2, vsBot);
  expect(enter(mine)).toEqual(open(mine));
});
