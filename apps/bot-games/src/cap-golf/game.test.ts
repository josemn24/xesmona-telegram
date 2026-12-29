import { capGolf, type State } from '@xesmona/games/cap-golf';
import { expect, it } from 'vitest';
import { gameOf } from '../games/fixtures';
import { inlineResults, invitationKeyboard, miniAppGameKeyboard } from '../games/invitations';
import { invitationText } from '../games/texts';
import { capGolfGame, gameText } from './game';

const link = 'https://t.me/test_bot/games';
const game = gameOf(capGolf.initialState(0), {
  gameType: 'cap-golf',
  round: 0,
  players: [
    { seat: 0, kind: 'human', displayName: 'Ada', telegramUserId: 1 },
    { seat: 1, kind: 'human', displayName: 'Ben', telegramUserId: 2 },
  ],
});

/** The pieces with each seat's ball in the hole or not. */
const balls = (blueIn: boolean, orangeIn: boolean): State['pieces'] => {
  const [a, b, blue, orange] = game.state.pieces;
  return [a, b, blueIn ? null : blue, orangeIn ? null : orange];
};
const ended = (state: Partial<State>, winnerSeat: 0 | 1 | null): typeof game => ({
  ...game,
  round: 1,
  status: 'finished',
  result: winnerSeat === null ? 'draw' : 'win',
  winnerSeat,
  state: { ...game.state, ...state },
});

it('is for two people, without bot or competitive mode, even in a group', () => {
  const buttons = invitationKeyboard(
    capGolfGame,
    { ...game, status: 'waiting' },
    { competitive: true },
  ).inline_keyboard.flat();
  expect(buttons).toEqual([
    expect.objectContaining({ callback_data: expect.stringMatching(/^cgj:/) }),
  ]);
  expect(invitationText(capGolfGame, 'Ada')).not.toContain('bot');
  const inline = JSON.stringify(inlineResults(capGolfGame, link, 'Ada', 1));
  expect(inline).toContain('cgi:j:1');
  expect(inline).not.toContain('cgi:b:1');
});

it('names both players and the idea of the game', () => {
  expect(gameText(game)).toBe(
    'Cap Golf\n🔵 Ada vs 🟠 Ben\n\nHit your ball with your cap. The first ball in the hole wins.',
  );
  expect(gameText({ ...game, status: 'expired' })).toContain('This game expired');
});

it('says how it ended, the winner and the rematch, whoever started', () => {
  const end = ended({ pieces: balls(true, false), shots: 7 }, 0);
  expect(gameText(end)).toBe(
    'Cap Golf · round 2\n🟠 Ben vs 🔵 Ada\n\n🔵 The ball went in after 7 shots.\nAda wins! 🎉',
  );
  expect(JSON.stringify(miniAppGameKeyboard('cg', end, link))).toContain('cgr:');
  expect(gameText(ended({ pieces: balls(true, true), shots: 6 }, null))).toContain(
    'Both balls went in.\nDraw! 🤝',
  );
  expect(gameText(ended({ shots: 24 }, 1))).toContain(
    'No ball went in after 12 shots each, so the nearest one decides.\nBen wins! 🎉',
  );
});
