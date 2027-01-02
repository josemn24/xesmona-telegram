import { applyMove, capGolf, initialState, outcome, type State } from '@xesmona/games/cap-golf';
import { expect, it } from 'vitest';
import { gameOf } from '../games/fixtures';
import { inlineResults } from '../games/inline';
import { invitationKeyboard, miniAppGameKeyboard } from '../games/keyboards';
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

it('is for two people or against the bot, without competitive mode, even in a group', () => {
  const buttons = invitationKeyboard(
    capGolfGame,
    { ...game, status: 'waiting' },
    { competitive: true },
  ).inline_keyboard.flat();
  expect(buttons).toEqual([
    expect.objectContaining({ callback_data: expect.stringMatching(/^cgj:/) }),
    expect.objectContaining({ callback_data: expect.stringMatching(/^cgb:/) }),
  ]);
  expect(invitationText(capGolfGame, 'Ada')).toContain('bot');
  const inline = JSON.stringify(inlineResults(capGolfGame, link, 'Ada', 1));
  expect(inline).toContain('cgi:j:1');
  expect(inline).toContain('cgi:b:1');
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

it('counts the shots up to the one that holed, without the last reply', () => {
  const near = { x: 300, y: 330 },
    ball = { x: 300, y: 270 };
  const far = { x: 500, y: 900 },
    farBall = { x: 500, y: 700 };
  const play = (state: State, dx: number, dy: number) => {
    const result = applyMove(state, state.turn, { dx, dy });
    if (!result.ok) throw new Error(result.reason);
    return result.state;
  };
  // Ada starts and holes, and Ben misses his last shot.
  const holed = play({ ...initialState(0), pieces: [near, far, ball, farBall] }, 0, -500);
  const missed = play(holed, 0, 100);
  expect(outcome(missed)).toEqual({ winner: 0 });
  expect(gameText({ ...ended(missed, 0), round: 0 })).toContain(
    '🔵 The ball went in after 1 shot.',
  );
  // Ben holes with the second shot, which ends the match.
  const start = { ...initialState(0), pieces: [far, near, farBall, ball] } satisfies State;
  const second = play(play(start, 0, 50), 0, -500);
  expect(outcome(second)).toEqual({ winner: 1 });
  expect(gameText({ ...ended(second, 1), round: 0 })).toContain(
    '🟠 The ball went in after 2 shots.',
  );
});

it('names the bot with its level, first in the rounds it starts', () => {
  const players: typeof game.players = [
    game.players[0]!,
    { seat: 1, kind: 'bot', displayName: 'Bot', telegramUserId: null },
  ];
  const vsBot = { mode: 'vs_bot', botLevel: 'hard', players } as const;
  expect(gameText({ ...game, ...vsBot, round: 1 })).toContain(
    'Cap Golf · round 2\n🟠 Bot (Hard) vs 🔵 Ada\n',
  );
  const lost = { ...ended({ pieces: balls(false, true), shots: 6 }, 1), ...vsBot };
  expect(gameText(lost)).toContain('🟠 The ball went in after 6 shots.\nThe bot wins! 🤖');
  const won = { ...ended({ pieces: balls(true, false), shots: 6 }, 0), ...vsBot };
  expect(gameText(won)).toContain('Ada wins! 🎉');
});
