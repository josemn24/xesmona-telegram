import { applyMove, initialState, type State } from '@xesmona/games/cap-golf';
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
function shoot(state: State, dx = 0, dy = -300): State {
  const result = applyMove(state, state.turn, { dx, dy });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}
const states = [initialState(0)];
for (let i = 0; i < 3; i++) states.push(shoot(states.at(-1)!));

describe('a Cap Golf match on screen', () => {
  it('plays my shot and then the reply, however the answer comes', () => {
    const mine = playback(open(snapshot(states[0]!, 1)), {
      type: 'prediction',
      snapshot: snapshot(states[1]!, 1),
    });
    const confirmed = snapshot(structuredClone(states[1]!), 2);
    let view = playback(mine, { type: 'confirmed', snapshot: confirmed });
    // The answer replaces the target without starting the shot again.
    expect(view.queue).toEqual([{ ...mine.queue[0], target: confirmed }]);
    expect(view.queue[0]!.shot).toBe(mine.queue[0]!.shot);
    const reply = snapshot(states[2]!, 3);
    view = playback(view, { type: 'confirmed', snapshot: reply });
    expect(view.queue.map((clip) => clip.shot.seat)).toEqual([0, 1]);
    while (view.queue.length)
      view = playback(view, { type: 'complete', shot: view.queue[0]!.shot });
    expect(view.shown).toBe(reply);
  });
  it('jumps to the board when it missed a shot, or it does not follow', () => {
    const now = open(snapshot(states[1]!, 2));
    const missed = snapshot(states[3]!, 4);
    expect(playback(now, { type: 'confirmed', snapshot: missed })).toEqual(open(missed));
    const other = snapshot(shoot(shoot(initialState(0), 100, -400)), 3);
    expect(playback(now, { type: 'confirmed', snapshot: other })).toEqual(open(other));
  });
  it('plays the first shot of a round the bot starts, and not a person’s', () => {
    const opened = snapshot(shoot(initialState(1, 2)), 5, { ...vsBot, round: 1 });
    const view = enter(opened);
    expect(view.shown.state).toEqual(initialState(1, 2));
    expect(view.queue).toMatchObject([{ bot: true, opening: true }]);
    const mine = snapshot(states[1]!, 2, vsBot);
    expect(enter(mine)).toEqual(open(mine));
  });
});
