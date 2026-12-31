import { describe, it, expect } from 'vitest';
import { initialState, applyMove, replayMs, timeout, type State } from '@xesmona/games/caps';
import { examples } from '@xesmona/games/caps/reference';
import {
  animate,
  celebrationMs,
  enter,
  open,
  playback,
  resetMs,
  sample,
  type Snapshot,
} from './playback';

function snapshot(state: State, version = state.shots): Snapshot {
  return {
    id: 'caps-test',
    gameType: 'caps',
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
  };
}
const initial = snapshot(initialState(0));
function step(s: Snapshot, move = { cap: 1, dx: 100, dy: 20 }) {
  const next = applyMove(s.state, s.state.turn, move);
  if (!next.ok) throw Error(next.reason);
  return snapshot(next.state);
}
const attack = structuredClone(initial);
attack.state.isKickoff = false;
attack.state.shots = 2;
attack.state.ball = { x: 300, y: 120 };
attack.state.caps[0] = { x: 300, y: 250 };
attack.state.caps[5] = { x: 60, y: 72 };
attack.state.caps[6] = { x: 60, y: 160 };
attack.state.caps[7] = { x: 540, y: 160 };
const finish = { cap: 0, dx: 0, dy: -720 };
const first = step(initial);
const second = step(first);
const prediction = { ...first, version: initial.version };
const predict = () => playback(open(initial), { type: 'prediction', snapshot: prediction });
// A setup round (ADR 0023): no pieces until both formations are in.
const setup = snapshot(initialState(0, undefined, 777, true), 0);
function choose(s: Snapshot, seat: 0 | 1, formation: 'balanced' | 'diamond', version: number) {
  const next = applyMove(s.state, seat, { formation });
  if (!next.ok) throw Error(next.reason);
  return snapshot(next.state, version);
}

describe('Cap Football timeline', () => {
  it('opens the first kick-off after the setup without a clip', () => {
    const waiting = choose(setup, 1, 'diamond', 1);
    const placed = choose(waiting, 0, 'balanced', 2);
    expect(placed.state.caps).toHaveLength(10);
    let view = playback(open(setup), { type: 'refresh', snapshot: waiting });
    expect(view).toEqual(open(waiting));
    view = playback(view, { type: 'confirmed', snapshot: placed });
    expect(view).toEqual(open(placed));
  });
  it('keeps an unchanged setup on refresh, and opens a new round in setup', () => {
    const again = { ...setup, state: structuredClone(setup.state) };
    expect(playback(open(setup), { type: 'refresh', snapshot: again }).shown.state).toBe(
      setup.state,
    );
    const rematch = { ...setup, round: 1, version: 9 };
    expect(playback(open(second), { type: 'refresh', snapshot: rematch })).toEqual(open(rematch));
    expect(playback(open(second), { type: 'confirmed', snapshot: rematch })).toEqual(open(rematch));
  });
  it('animates the local shot once even if two acknowledgements arrive in flight', () => {
    let view = predict();
    const shot = view.queue[0]!.shot;
    view = playback(view, { type: 'confirmed', snapshot: first });
    view = playback(view, { type: 'confirmed', snapshot: structuredClone(first) });
    expect(view.queue).toHaveLength(1);
    expect(view.queue[0]!.shot).toBe(shot);
    expect(view.shown).toBe(initial);
    view = playback(view, { type: 'complete', shot });
    expect(view).toEqual(open(first));
    expect(playback(view, { type: 'confirmed', snapshot: first })).toEqual(open(first));
  });
  it('holds a rival shot until the local shot finishes', () => {
    let view = playback(predict(), { type: 'confirmed', snapshot: first });
    view = playback(view, { type: 'confirmed', snapshot: second });
    expect(view.queue).toHaveLength(2);
    view = playback(view, { type: 'complete', shot: view.queue[0]!.shot });
    expect(view.shown).toEqual(first);
    expect(view.queue[0]!.target).toEqual(second);
    expect(playback(view, { type: 'complete', shot: view.queue[0]!.shot })).toEqual(open(second));
  });
  it('uses the server position even when a prediction differs and ignores late replies', () => {
    const authoritative = structuredClone(first);
    authoritative.state.caps[1]!.x++;
    const view = playback(predict(), { type: 'confirmed', snapshot: authoritative });
    const done = playback(view, { type: 'complete', shot: view.queue[0]!.shot });
    expect(done).toEqual(open(authoritative));
    const newer = playback(done, { type: 'refresh', snapshot: second });
    expect(playback(newer, { type: 'rejected', snapshot: initial })).toBe(newer);
    expect(playback(newer, { type: 'confirmed', snapshot: first })).toBe(newer);
  });
  it('never shows the winning goal early or replays it after a late confirmation', () => {
    const before = snapshot({ ...attack.state, score: [1, 0] });
    const win = step(before, finish);
    const predicted = playback(open(before), {
      type: 'prediction',
      snapshot: { ...win, version: before.version },
    });
    const shot = predicted.queue[0]!.shot;
    const run = animate(shot);
    const finished = {
      ...win,
      status: 'finished' as const,
      winnerSeat: 0 as const,
      result: 'win' as const,
    };
    const confirmed = playback(predicted, { type: 'confirmed', snapshot: finished });
    expect(confirmed.shown).toBe(before);
    const crossed = playback(confirmed, { type: 'crossed', shot });
    expect(crossed.shown).toEqual(finished);
    expect(sample(run, win.state, run.duration + celebrationMs)).toMatchObject({ done: true });
    const done = playback(crossed, { type: 'complete', shot });
    expect(playback(done, { type: 'confirmed', snapshot: finished })).toEqual(open(finished));
  });
  it('restores a rejected shot before a GET succeeds and ignores a stale animation callback', () => {
    const before = predict();
    const rejected = playback(before, { type: 'rejected', snapshot: initial });
    expect(rejected).toEqual({ ...open(initial), recovering: true });
    const late = playback(rejected, { type: 'complete', shot: before.queue[0]!.shot });
    expect(late).toBe(rejected);
    expect(playback(late, { type: 'refresh', snapshot: first })).toEqual(open(first));
  });
  it('jumps to current state for reconnects, gaps, discontinuities and rematches', () => {
    expect(playback(open(initial), { type: 'refresh', snapshot: first })).toEqual(open(first));
    expect(playback(open(initial), { type: 'confirmed', snapshot: second })).toEqual(open(second));
    const changed = structuredClone(initial);
    changed.state.caps[1]!.x++;
    expect(playback(open(changed), { type: 'confirmed', snapshot: first })).toEqual(open(first));
    const rematch = { ...initial, round: 1, version: 4, state: initialState(1) };
    const view = playback(predict(), { type: 'confirmed', snapshot: rematch });
    expect(view).toEqual(open(rematch));
    expect(playback(view, { type: 'confirmed', snapshot: first })).toBe(view);
  });
  it('uses the goal step for the score, then celebrates and walks back to kick-off', () => {
    const goal = step(attack, finish);
    const view = playback(open(attack), { type: 'confirmed', snapshot: goal });
    const { shot } = view.queue[0]!;
    const run = animate(shot);
    expect(run.goal).toBe(0);
    expect(view.shown.state.score).toEqual([0, 0]);
    expect(sample(run, goal.state, run.duration - 0.01).crossed).toBe(false);
    const crossing = sample(run, goal.state, run.duration);
    expect(crossing.position.ball.y).toBeLessThan(0);
    expect(crossing.done).toBe(false);
    const scored = playback(view, { type: 'crossed', shot });
    expect(scored.shown.state.score).toEqual([1, 0]);
    expect(scored.queue).toHaveLength(1);
    expect(sample(run, goal.state, run.duration + celebrationMs + resetMs + 1).done).toBe(true);
    expect(playback(scored, { type: 'complete', shot })).toEqual(open(goal));
  });
});

describe('Cap Football against the bot', () => {
  const match: Snapshot = {
    ...attack,
    mode: 'vs_bot',
    botLevel: 'hard',
    players: [
      { seat: 0, displayName: 'Ada', kind: 'human' },
      { seat: 1, displayName: 'Bot', kind: 'bot' },
    ],
  };
  const kick = finish;
  const human = { ...match, state: step(match, kick).state };
  const reply = { ...match, version: 2, state: step(human, { cap: 3, dx: -340, dy: 300 }).state };
  const predictGoal = () => playback(open(match), { type: 'prediction', snapshot: human });
  const confirm = (view: ReturnType<typeof open>) =>
    playback(view, { type: 'confirmed', snapshot: structuredClone(reply) });

  it('keeps the drag on an unchanged initial refresh and replaces a corrected board', () => {
    const refreshed = structuredClone(match);
    const update = () => playback(open(match), { type: 'refresh', snapshot: refreshed });
    expect(update().shown.state).toBe(match.state);
    refreshed.state.caps[3]!.x++;
    expect(update().shown.state).toBe(refreshed.state);
    const again = { ...match, state: initialState(0), round: 1, version: 3 };
    expect(playback(open(match), { type: 'refresh', snapshot: again }).shown.state).toBe(
      again.state,
    );
  });

  it.each([true, false])(
    'waits for the player, reset and confirmation (early reply %s)',
    (early) => {
      let view = predictGoal();
      const local = view.queue[0]!;
      expect(local.bot).toBe(false);
      if (early) view = confirm(view);
      const run = animate(local.shot);
      expect(run.delay).toBe(0);
      expect(view.shown.state.score).toEqual([0, 0]);
      view = playback(view, { type: 'crossed', shot: local.shot });
      expect(view.shown.state.score).toEqual([1, 0]);
      expect(sample(run, human.state, run.duration + celebrationMs + resetMs - 1).done).toBe(false);
      view = playback(view, { type: 'complete', shot: local.shot });
      if (!early) {
        expect(view.queue).toHaveLength(0);
        view = confirm(view);
      }
      const bot = view.queue[0]!;
      expect(bot.bot).toBe(true);
      const shot = animate(bot.shot, undefined, bot.bot);
      expect(shot.delay).toBe(500);
      for (const ms of [0, 250, 499.99]) {
        expect(sample(shot, reply.state, ms)).toMatchObject({
          highlight: 8,
          position: { caps: human.state.caps, ball: human.state.ball },
          crossed: false,
          done: false,
        });
      }
      view = confirm(view);
      expect(view.queue).toHaveLength(1);
      expect(view.queue[0]!.shot).toBe(bot.shot);
      expect(sample(shot, reply.state, 500).highlight).toBeUndefined();
      expect(sample(shot, reply.state, 510).position).not.toEqual(bot.shot.before);
      expect(sample(shot, reply.state, shot.duration - 1).crossed).toBe(false);
      expect(sample(shot, reply.state, shot.duration)).toMatchObject({
        crossed: false,
        done: true,
      });
      expect(view.shown.state.score).toEqual([1, 0]);
      expect(human.state.isKickoff).toBe(true);
      expect(reply.state.isKickoff).toBe(false);
      view = playback(view, { type: 'complete', shot: bot.shot });
      expect(confirm(view)).toEqual(open(reply));
    },
  );

  it('cancels the bot clip on recovery, a rematch or a discontinuity', () => {
    const view = confirm(predictGoal());
    const next = { ...match, version: 3, round: 1 };
    const reset = playback(view, { type: 'confirmed', snapshot: next });
    expect(reset).toEqual(open(next));
    expect(playback(reset, { type: 'complete', shot: view.queue[1]!.shot })).toBe(reset);
    expect(playback(view, { type: 'refresh', snapshot: reply })).toEqual(open(reply));
    expect(confirm(open(match))).toEqual(open(reply));
    const other = structuredClone(reply);
    other.state.last!.before.ball.y++;
    expect(playback(predictGoal(), { type: 'confirmed', snapshot: other })).toEqual(open(other));
  });

  it('never signals after a human winner or on a two-player shot', () => {
    const before = { ...match, state: { ...match.state, score: [1, 0] as [number, number] } };
    const win = { ...match, state: step(before, kick).state };
    const view = playback(open(before), { type: 'prediction', snapshot: win });
    const final = playback(view, {
      type: 'confirmed',
      snapshot: { ...win, version: 1, status: 'finished' },
    });
    expect(final.queue.map((c) => c.bot)).toEqual([false]);
    expect(
      playback(predict(), { type: 'confirmed', snapshot: second }).queue.map((c) => c.bot),
    ).toEqual([false, false]);
  });
});

describe('replay length', () => {
  // The server starts the next clock after `replayMs` (ADR 0024): the animation must end then.
  it('ends exactly when the server starts the next clock', () => {
    const target = initialState(0);
    for (const { name, before, shot } of examples) {
      const run = animate({ ...shot, before });
      const total = replayMs({ ...shot, before });
      expect(total, name).toBe(run.duration + (run.goal === null ? 0 : celebrationMs + resetMs));
      // The clock delay is rounded up (`clockDelayMs`), so floating point never ends it early.
      expect(sample(run, target, Math.ceil(total)).done, name).toBe(true);
      expect(sample(run, target, total - 1).done, name).toBe(false);
    }
  });
});

describe('timeouts (ADR 0024)', () => {
  function timedOut(s: Snapshot, version = s.version + 1) {
    const next = timeout(s.state, s.state.turn);
    if (!next.ok) throw Error(next.reason);
    return { ...snapshot(next.state), version };
  }

  it('plays the timeout as a clip, then shows its state', () => {
    const after = timedOut(first);
    const view = playback(open(first), { type: 'confirmed', snapshot: after });
    expect(view.shown).toBe(first);
    const clip = view.queue[0];
    expect(clip?.target).toBe(after);
    if (!clip) throw Error('no clip');
    const run = animate(clip.shot);
    expect(run).toMatchObject({ duration: 0, goal: 0, timeout: true });
    // The banner at once, then the walk back to the kick-off, as long as the server waits.
    expect(sample(run, after.state, 0)).toMatchObject({ crossed: true, done: false });
    expect(sample(run, after.state, replayMs(clip.shot))).toMatchObject({ done: true });
    expect(replayMs(clip.shot)).toBe(celebrationMs + resetMs);

    const crossed = playback(view, { type: 'crossed', shot: clip.shot });
    expect(crossed.shown.state.score).toEqual([1, 0]);
    expect(playback(crossed, { type: 'complete', shot: clip.shot })).toMatchObject({
      shown: after,
      queue: [],
    });
  });

  it('keeps the clip when the HTTP answer follows the broadcast', () => {
    const after = timedOut(first);
    const view = playback(open(first), { type: 'confirmed', snapshot: after });
    const again = playback(view, { type: 'confirmed', snapshot: { ...after } });
    expect(again.queue).toHaveLength(1);
    expect(again.queue[0]?.shot).toBe(view.queue[0]?.shot);
  });

  it('replaces a late predicted shot with the timeout', () => {
    // Ada shoots after her time ran out: the server answers with the timeout instead.
    const view = predict();
    expect(view.queue).toHaveLength(1);
    const after = timedOut(initial, initial.version + 1);
    const next = playback(view, { type: 'confirmed', snapshot: after });
    expect(next.shown).toBe(initial);
    expect(next.queue).toHaveLength(1);
    expect(next.queue[0]?.target).toBe(after);
  });

  it('replaces a late winning shot whether it is rolling, has scored or has finished', () => {
    // 1–1, and Ada's shot would win; it reached the server after her time ran out.
    const before = snapshot({ ...attack.state, score: [1, 1] });
    const win = step(before, finish);
    const predicted = playback(open(before), {
      type: 'prediction',
      snapshot: { ...win, version: before.version },
    });
    const shot = predicted.queue[0]!.shot;
    const crossed = playback(predicted, { type: 'crossed', shot });
    expect(crossed.shown.state.score).toEqual([2, 1]);
    const finished = playback(crossed, { type: 'complete', shot });
    expect(finished.queue).toEqual([]);

    const after = timedOut(before);
    expect(after.state.score).toEqual([1, 2]);
    for (const [moment, view] of [
      ['rolling', predicted],
      ['scored', crossed],
      ['finished', finished],
    ] as const) {
      const next = playback(view, { type: 'confirmed', snapshot: after });
      // The board goes back to the server's position and score, then plays the timeout.
      expect(next.shown, moment).toBe(before);
      expect(
        next.queue.map((clip) => clip.target),
        moment,
      ).toEqual([after]);
      expect(next.queue[0]?.shot, moment).toBe(after.state.last);
      const done = playback(playback(next, { type: 'crossed', shot: next.queue[0]!.shot }), {
        type: 'complete',
        shot: next.queue[0]!.shot,
      });
      expect(done.shown, moment).toBe(after);
    }
  });

  it('queues a timeout after a shot still playing', () => {
    const shot = playback(open(initial), { type: 'confirmed', snapshot: first });
    const after = timedOut(first);
    const view = playback(shot, { type: 'confirmed', snapshot: after });
    expect(view.queue.map((clip) => clip.target)).toEqual([first, after]);
  });

  it("jumps to a timeout it can't follow", () => {
    const after = timedOut(second);
    expect(playback(open(initial), { type: 'confirmed', snapshot: after })).toEqual(open(after));
  });
});

describe('a round the bot starts', () => {
  const vsBot = {
    mode: 'vs_bot' as const,
    round: 1,
    players: [
      { seat: 0 as const, displayName: 'Ada', kind: 'human' as const },
      { seat: 1 as const, displayName: 'Bot', kind: 'bot' as const },
    ],
  };
  const choosing = { ...snapshot(initialState(1, undefined, 777, true), 5), ...vsBot };
  const placed = choose(choose(choosing, 0, 'balanced', 6), 1, 'diamond', 7);
  const opened = { ...step(placed), ...vsBot, version: 8 };
  const view = enter(opened);

  it('plays the kick-off from the formations and ends at the saved pitch', () => {
    expect(view.shown.state).toEqual(placed.state);
    expect(view.queue).toMatchObject([{ target: opened, shot: opened.state.last, bot: true }]);
    const done = playback(view, { type: 'complete', shot: view.queue[0]!.shot });
    expect(done).toEqual(open(opened));
    const same = structuredClone(opened);
    expect(playback(done, { type: 'refresh', snapshot: same })).toEqual(open(opened));
  });

  it.each(['confirmed', 'refresh'] as const)('plays when the setup ends (%s)', (type) => {
    const started = playback(open(choosing), { type, snapshot: opened });
    expect(started).toEqual(view);
    // The answer and its broadcast both arrive: the shot goes on.
    const again = playback(started, { type: 'confirmed', snapshot: structuredClone(opened) });
    expect(again.queue).toHaveLength(1);
    expect(again.queue[0]!.shot).toBe(started.queue[0]!.shot);
  });

  it('is not cut by the refresh on connecting, but gives way to a newer pitch', () => {
    const same = structuredClone(opened);
    expect(playback(view, { type: 'refresh', snapshot: same })).toBe(view);
    const newer = { ...step(step(opened)), ...vsBot, version: 10 };
    expect(playback(view, { type: 'refresh', snapshot: newer })).toEqual(open(newer));
  });

  it('plays nothing for a person’s first shot, two people or a later pitch', () => {
    const boards = [
      { ...first, ...vsBot, round: 0 },
      { ...opened, mode: 'pvp' as const },
      { ...step(opened), ...vsBot },
      choosing,
    ];
    for (const next of boards) expect(enter(next)).toEqual(open(next));
  });
});
