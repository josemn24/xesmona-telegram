import { chess, initialState, stateAt, timeout, type State } from '@xesmona/games/chess';
import { timeControlFor, type ClockSnapshot } from '@xesmona/games/clock';
import { describe, expect, it } from 'vitest';
import { gameOf } from '../games/fixtures';
import { inlineResults } from '../games/inline';
import {
  inlineLevelKeyboard,
  invitationKeyboard,
  levelKeyboard,
  miniAppGameKeyboard,
} from '../games/keyboards';
import { chatView } from '../games/views';
import { invitationText } from '../games/texts';
import { nextRound, nextTurn } from '../games/turns';
import { chessGame, gameText } from './game';

const link = 'https://t.me/test_bot/games';
const game = gameOf(initialState(0), {
  gameType: 'chess',
  round: 0,
  players: [
    { seat: 0, kind: 'human', displayName: 'Ada', telegramUserId: 1 },
    { seat: 1, kind: 'human', displayName: 'Ben', telegramUserId: 2 },
  ],
});

it('is for two people or the bot, with a competitive mode in a group', () => {
  const buttons = invitationKeyboard(
    chessGame,
    { ...game, status: 'waiting' },
    { competitive: true },
  ).inline_keyboard.flat();
  expect(buttons).toEqual([
    expect.objectContaining({ callback_data: expect.stringMatching(/^chj:/) }),
    expect.objectContaining({ callback_data: expect.stringMatching(/^chb:/) }),
    expect.objectContaining({ callback_data: expect.stringMatching(/^chc:/) }),
  ]);
  expect(invitationText(chessGame, 'Ada')).toBe(
    "Ada wants to play Chess. Who's in?\n\nOr play against the bot.",
  );
  const inline = JSON.stringify(inlineResults(chessGame, link, 'Ada', 1));
  expect(inline).toContain('chi:j:1');
  expect(inline).toContain('chi:b:1');
});

it('names White first, and swaps the colours in the rematch', () => {
  expect(gameText(game)).toBe('Chess\n⚪ Ada vs ⚫ Ben\n\nThe game is on: open it to play.');
  const over = { ...game, status: 'finished', result: 'win', winnerSeat: 1 } as const;
  const { state } = nextRound(chess, over);
  expect(gameText({ ...game, round: 1, state })).toContain('Chess · round 2\n⚪ Ben vs ⚫ Ada\n');
  expect(gameText({ ...game, status: 'expired' })).toContain('This game expired');
});

it('saves the winning move, and says why the game ended, with a rematch', () => {
  const state = stateAt('7k/8/6K1/8/8/8/8/R7 w - - 10 80');
  const turn = nextTurn(chess, { ...game, state }, 0, { from: 'a1', to: 'a8' });
  if (!turn.ok) throw new Error(turn.reason);
  expect(turn.save).toMatchObject({ status: 'finished', result: 'win', winnerSeat: 0 });
  const mate = {
    ...game,
    status: 'finished',
    result: 'win',
    winnerSeat: 0,
    state: turn.save.state,
  } as const;
  expect(gameText(mate)).toBe('Chess\n⚪ Ada vs ⚫ Ben\n\nCheckmate\nAda wins! 🎉');
  expect(JSON.stringify(miniAppGameKeyboard('ch', mate, link))).toContain('chr:');
  const stalemate = stateAt('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  expect(gameText({ ...mate, result: 'draw', winnerSeat: null, state: stalemate })).toContain(
    '\n\nStalemate\nDraw! 🤝',
  );
});

it('says in the chat that a player resigned or both agreed a draw', () => {
  const resigned = nextTurn(chess, game, 1, { action: 'resign' });
  if (!resigned.ok) throw new Error(resigned.reason);
  expect(
    gameText({ ...game, status: 'finished', winnerSeat: 0, state: resigned.save.state }),
  ).toContain('\n\nResignation\nAda wins! 🎉');
  const offered = nextTurn(chess, game, 0, { from: 'e2', to: 'e4', offerDraw: true });
  if (!offered.ok) throw new Error(offered.reason);
  const { state } = offered.save;
  const agreed = nextTurn(chess, { ...game, state }, 1, { action: 'acceptDraw' });
  if (!agreed.ok) throw new Error(agreed.reason);
  expect(agreed.save).toMatchObject({ status: 'finished', result: 'draw' });
  expect(gameText({ ...game, status: 'finished', state: agreed.save.state })).toContain(
    '\n\nDraw by agreement\nDraw! 🤝',
  );
});

it('offers the three levels', () => {
  const invitation = { ...game, status: 'waiting' as const };
  for (const keyboard of [levelKeyboard(chessGame, invitation), inlineLevelKeyboard(chessGame, 1)])
    expect(keyboard.inline_keyboard.flat().map((b) => b.text)).toEqual([
      '🙂 Easy',
      '😐 Normal',
      '😈 Hard',
    ]);
});

describe('competitive mode', () => {
  const timeControl = timeControlFor('chess');
  if (!timeControl) throw new Error('no preset');
  const clock: ClockSnapshot = {
    timeControl,
    ms: [300_000, 300_000],
    runningSeat: null,
    since: null,
    pause: null,
    lobby: null,
    endReason: null,
  };
  const view = chatView(chessGame, link);
  if (!view) throw new Error('no view');
  /** The chat message once the player to move at `state` runs out of time. */
  const outOfTime = (state: State) => {
    const ended = timeout(state, state.turn);
    if (!ended.ok) throw new Error(ended.reason);
    const winner = ended.state.end?.winner ?? null;
    return view({
      ...game,
      status: 'finished',
      state: ended.state,
      result: winner === null ? 'draw' : 'win',
      winnerSeat: winner,
      clock: { ...clock, endReason: 'flag' },
    });
  };

  it('shows the preset, and no goals', () => {
    const invited = view({ ...game, status: 'waiting', mode: null, clock });
    expect(invited.text).toBe(
      "Ada wants to play Chess. Who's in?\n⏱ Competitive · 5+3\n\nOr play against the bot.",
    );
    const lobby = { ready: [], deadline: 0 };
    expect(view({ ...game, status: 'lobby', clock: { ...clock, lobby } }).text).toContain(
      'Waiting for both players to be ready',
    );
  });

  it('says once who won on time, without a rematch', () => {
    const { text, keyboard } = outOfTime(initialState(0));
    expect(text).toBe(
      'Chess\n⚪ Ada vs ⚫ Ben\n\nOut of time\nBen wins! 🎉\n\nStart another with /chess.',
    );
    expect(JSON.stringify(keyboard)).not.toContain('chr:');
  });

  it('says why running out of time was a draw', () => {
    expect(outOfTime(stateAt('4k3/8/8/8/8/8/8/Q3K3 w - - 0 40')).text).toContain(
      '\n\nOut of time, but too few pieces to give mate\nDraw! 🤝\n\nStart another with /chess.',
    );
  });
});
