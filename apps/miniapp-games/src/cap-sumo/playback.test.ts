import { applyMove, initialState, type State } from '@xesmona/games/cap-sumo';
import { describe, expect, it } from 'vitest';
import { enter, open, playback, type Snapshot } from './playback';

const snapshot = (state: State, version: number, fields: Partial<Snapshot> = {}): Snapshot => ({
  id: 'game',
  gameType: 'cap-sumo',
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
function shoot(state: State, dx = 300): State {
  const result = applyMove(state, state.turn, { cap: 0, dx, dy: 0 });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
const start = initialState(0, 7);
const first = shoot(start),
  second = shoot(first);
const before = snapshot(start, 1);
const predicted = snapshot(first, 1),
  confirmed = snapshot(structuredClone(first), 2);
const began = playback(open(before), { type: 'prediction', snapshot: predicted });

describe('the match on screen', () => {
  it('plays my shot at once and shows its result at the end', () => {
    expect(began.shown).toBe(before);
    expect(began.queue).toEqual([{ target: predicted, shot: first.last, bot: false }]);
    const answered = playback(began, { type: 'confirmed', snapshot: confirmed });
    // The same clip goes on, towards the server's state.
    expect(answered.queue).toHaveLength(1);
    expect(answered.queue[0]!.shot).toBe(began.queue[0]!.shot);
    const done = playback(answered, { type: 'complete', shot: answered.queue[0]!.shot });
    expect(done).toEqual(open(confirmed));
  });

  it('does not play my shot again if the answer comes after it', () => {
    const done = playback(began, { type: 'complete', shot: began.queue[0]!.shot });
    expect(playback(done, { type: 'confirmed', snapshot: confirmed })).toEqual(open(confirmed));
  });

  it('queues the rival’s shot behind mine', () => {
    const answered = playback(began, { type: 'confirmed', snapshot: confirmed });
    const theirs = snapshot(second, 3);
    const both = playback(answered, { type: 'confirmed', snapshot: theirs });
    expect(both.queue.map((c) => c.target)).toEqual([confirmed, theirs]);
    expect(both.shown).toBe(before);
  });

  it('goes back to the server’s board when a shot is refused, until it is refreshed', () => {
    const refused = playback(began, { type: 'rejected', snapshot: before });
    expect(refused).toEqual({ shown: before, queue: [], recovering: true });
    expect(playback(refused, { type: 'refresh', snapshot: before }).recovering).toBe(false);
  });

  it('keeps the board under a drag when a refresh brings the same one', () => {
    const same = snapshot(structuredClone(start), 1);
    expect(playback(open(before), { type: 'refresh', snapshot: same }).shown.state).toBe(start);
    const changed = snapshot(first, 2);
    expect(playback(open(before), { type: 'refresh', snapshot: changed })).toEqual(open(changed));
  });

  it('jumps to the latest board when updates were missed, and on a rematch or expiry', () => {
    const missed = snapshot(second, 3);
    expect(playback(open(before), { type: 'confirmed', snapshot: missed })).toEqual(open(missed));
    for (const fields of [{ round: 1 }, { status: 'expired' as const }]) {
      const next = snapshot(initialState(1, 9), 5, fields);
      expect(playback(began, { type: 'confirmed', snapshot: next })).toEqual(open(next));
    }
  });

  describe('against the bot', () => {
    const vsBot: Partial<Snapshot> = {
      mode: 'vs_bot',
      botLevel: 'hard',
      players: [
        { seat: 0, kind: 'human', displayName: 'Ada' },
        { seat: 1, kind: 'bot', displayName: 'Bot' },
      ],
    };
    const mine = snapshot(first, 1, vsBot),
      half = snapshot(structuredClone(first), 2, vsBot),
      reply = snapshot(structuredClone(second), 3, vsBot);
    const shot = playback(open(snapshot(start, 1, vsBot)), { type: 'prediction', snapshot: mine });

    it.each([
      ['the answer alone', [reply]],
      ['the broadcast of my shot first', [half, reply]],
      ['the broadcast of my shot last', [reply, half]],
    ])('plays my shot and then the bot’s, with %s', (_, updates) => {
      let view = shot;
      for (const update of updates) view = playback(view, { type: 'confirmed', snapshot: update });
      expect(view.queue.map((c) => c.bot)).toEqual([false, true]);
      expect(view.queue[0]!.shot).toBe(shot.queue[0]!.shot);
      for (const { shot } of view.queue) view = playback(view, { type: 'complete', shot });
      expect(view).toEqual(open(reply));
    });
    it('plays only the bot’s if mine had ended', () => {
      const done = playback(shot, { type: 'complete', shot: shot.queue[0]!.shot });
      const view = playback(done, { type: 'confirmed', snapshot: reply });
      expect(view.queue).toEqual([{ target: reply, shot: second.last, bot: true }]);
    });
  });

  describe('a round the bot starts', () => {
    const vsBot: Partial<Snapshot> = {
      mode: 'vs_bot',
      round: 1,
      players: [
        { seat: 0, kind: 'human', displayName: 'Ada' },
        { seat: 1, kind: 'bot', displayName: 'Bot' },
      ],
    };
    const board = initialState(1, 7);
    const opened = snapshot(shoot(board), 5, vsBot);
    const view = enter(opened);

    it('plays the bot’s first shot from the start and ends at the saved board', () => {
      expect(view.shown.state).toEqual(board);
      expect(view.queue).toMatchObject([{ target: opened, shot: opened.state.last, bot: true }]);
      const done = playback(view, { type: 'complete', shot: view.queue[0]!.shot });
      expect(done).toEqual(open(opened));
      // The refresh on connecting comes after it: it isn't played again.
      const same = structuredClone(opened);
      expect(playback(done, { type: 'refresh', snapshot: same })).toEqual(open(opened));
    });

    it('is not cut by the refresh on connecting, but gives way to a newer board', () => {
      const same = structuredClone(opened);
      expect(playback(view, { type: 'refresh', snapshot: same })).toBe(view);
      const expired = { ...same, version: 6, status: 'expired' as const };
      expect(playback(view, { type: 'refresh', snapshot: expired })).toEqual(open(expired));
      const newer = snapshot(shoot(shoot(opened.state)), 7, vsBot);
      expect(playback(view, { type: 'refresh', snapshot: newer })).toEqual(open(newer));
    });

    it.each(['confirmed', 'refresh'] as const)('plays on a rematch while open (%s)', (type) => {
      const over = open(snapshot(second, 4, { ...vsBot, round: 0, status: 'finished' }));
      expect(playback(over, { type, snapshot: opened })).toEqual(view);
    });

    it('plays nothing for a person’s first shot, two people or a later board', () => {
      const boards = [
        snapshot(first, 2, { ...vsBot, round: 0 }),
        snapshot(shoot(board), 5, { round: 1 }),
        snapshot(shoot(opened.state), 6, vsBot),
        snapshot(board, 4, vsBot),
      ];
      for (const next of boards) expect(enter(next)).toEqual(open(next));
    });
  });

  it('ignores older versions and the end of a dropped clip', () => {
    const now = open(snapshot(second, 3));
    expect(playback(now, { type: 'confirmed', snapshot: confirmed })).toBe(now);
    expect(playback(now, { type: 'complete', shot: first.last! })).toBe(now);
  });

  it('tells apart boards that differ only in a cap that is out', () => {
    const caps = start.caps.map((p, i) => (i === 3 ? null : p));
    const lost = snapshot({ ...start, caps }, 1);
    expect(playback(open(before), { type: 'refresh', snapshot: lost })).toEqual(open(lost));
  });
});
