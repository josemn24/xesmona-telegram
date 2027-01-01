import { capSumo } from '@xesmona/games/cap-sumo';
import { expect, it } from 'vitest';
import { gameOf } from '../games/fixtures';
import { hasBot } from '../games/chat-game';
import { inlineResults } from '../games/inline';
import { invitationKeyboard, miniAppGameKeyboard } from '../games/keyboards';
import { capSumoGame, gameText } from './game';

const link = 'https://t.me/test_bot/games';
const game = gameOf(capSumo.initialState(0), {
  gameType: 'cap-sumo',
  round: 0,
  players: [
    { seat: 0, kind: 'human', displayName: 'Ada', telegramUserId: 1 },
    { seat: 1, kind: 'human', displayName: 'Ben', telegramUserId: 2 },
  ],
});

it('is for two people or against the bot, without competitive mode, even in a group', () => {
  expect(hasBot(capSumoGame)).toBe(true);
  const buttons = invitationKeyboard(
    capSumoGame,
    { ...game, status: 'waiting' },
    { competitive: true },
  ).inline_keyboard.flat();
  expect(buttons).toEqual([
    expect.objectContaining({ callback_data: expect.stringMatching(/^csj:/) }),
    expect.objectContaining({ callback_data: expect.stringMatching(/^csb:/) }),
  ]);
  const inline = JSON.stringify(inlineResults(capSumoGame, link, 'Ada', 1));
  expect(inline).toContain('csi:j:1');
  expect(inline).toContain('csi:b:1');
});

it('names both players and the idea of the game', () => {
  expect(gameText(game)).toBe(
    "Cap Sumo\n🔵 Ada vs 🟠 Ben\n\nPush the other player's caps off the platform. It keeps shrinking!",
  );
  expect(gameText({ ...game, status: 'expired' })).toContain('This game expired');
});

it('shows the caps left, the winner and the rematch, whoever started', () => {
  const caps = game.state.caps.map((p, i) => (i < 2 ? p : null));
  const end: typeof game = {
    ...game,
    round: 1,
    status: 'finished',
    result: 'win',
    winnerSeat: 0,
    state: { ...game.state, caps },
  };
  expect(gameText(end)).toBe(
    'Cap Sumo · round 2\n🟠 Ben vs 🔵 Ada\n\nCaps left: 🟠 0 – 2 🔵\nAda wins! 🎉',
  );
  expect(gameText({ ...end, winnerSeat: null, result: 'draw' })).toContain('Draw! 🤝');
  expect(JSON.stringify(miniAppGameKeyboard('cs', end, link))).toContain('csr:');
});

it('names the bot with its level, first in the rounds it starts', () => {
  const match: typeof game = {
    ...game,
    mode: 'vs_bot',
    botLevel: 'hard',
    round: 1,
    players: [game.players[0]!, { seat: 1, kind: 'bot', displayName: 'Bot', telegramUserId: null }],
  };
  expect(gameText(match)).toContain('Cap Sumo · round 2\n🟠 Bot (Hard) vs 🔵 Ada\n');
  const end: typeof game = {
    ...match,
    status: 'finished',
    result: 'win',
    winnerSeat: 1,
    state: { ...game.state, caps: game.state.caps.map((p, i) => (i < 4 ? null : p)) },
  };
  expect(gameText(end)).toContain('Caps left: 🟠 4 – 0 🔵\nThe bot wins! 🤖');
  expect(gameText({ ...end, winnerSeat: 0 })).toContain('Ada wins! 🎉');
});
