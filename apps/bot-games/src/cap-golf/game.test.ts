import { capGolf } from '@xesmona/games/cap-golf';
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
    'Cap Golf\n🔵 Ada vs 🟠 Ben\n\nThree holes: get your cap in with the fewest shots.',
  );
  expect(gameText({ ...game, status: 'expired' })).toContain('This game expired');
});

it('shows both totals, the winner and the rematch, whoever started', () => {
  const end: typeof game = {
    ...game,
    round: 1,
    status: 'finished',
    result: 'win',
    winnerSeat: 0,
    state: {
      ...game.state,
      strokes: [
        [2, 3, 2],
        [2, 4, 3],
      ],
    },
  };
  expect(gameText(end)).toBe(
    'Cap Golf · round 2\n🟠 Ben vs 🔵 Ada\n\nShots: 🟠 9 – 7 🔵\nAda wins! 🎉',
  );
  expect(gameText({ ...end, winnerSeat: null, result: 'draw' })).toContain('Draw! 🤝');
  expect(JSON.stringify(miniAppGameKeyboard('cg', end, link))).toContain('cgr:');
});
