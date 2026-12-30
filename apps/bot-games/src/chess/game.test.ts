import { chess, initialState, stateAt } from '@xesmona/games/chess';
import { expect, it } from 'vitest';
import { gameOf } from '../games/fixtures';
import {
  inlineLevelKeyboard,
  inlineResults,
  invitationKeyboard,
  levelKeyboard,
  miniAppGameKeyboard,
} from '../games/invitations';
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

it('is for two people or the bot, without a competitive mode, even in a group', () => {
  const buttons = invitationKeyboard(
    chessGame,
    { ...game, status: 'waiting' },
    { competitive: true },
  ).inline_keyboard.flat();
  expect(buttons).toEqual([
    expect.objectContaining({ callback_data: expect.stringMatching(/^chj:/) }),
    expect.objectContaining({ callback_data: expect.stringMatching(/^chb:/) }),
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
