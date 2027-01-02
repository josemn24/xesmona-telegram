import { caps, initialState, type LastShot } from '@xesmona/games/caps';
import { it, expect } from 'vitest';
import { gameOf } from '../games/fixtures';
import { nextTurn } from '../games/turns';
import { hasBot } from '../games/chat-game';
import { inlineResults } from '../games/inline';
import { invitationKeyboard, miniAppGameKeyboard } from '../games/keyboards';
import { capsGame, gameText } from './game';

const link = 'https://t.me/test_bot/games';
// Shots need placed pieces: `initialState` without the setup places a round straight away.
const placed = (starting: 0 | 1, seed?: number) => initialState(starting, undefined, seed);
const game = gameOf(caps.initialState(0), {
  gameType: 'caps',
  round: 0,
  players: [
    { seat: 0, kind: 'human', displayName: 'Ada', telegramUserId: 1 },
    { seat: 1, kind: 'human', displayName: 'Ben', telegramUserId: 2 },
  ],
});
it('ends on shot 60 whether the human or the bot takes it', () => {
  const quiet = { cap: 1, dx: 38, dy: 0 };
  for (const shots of [58, 59]) {
    const match = gameOf(
      { ...placed(0), isKickoff: false, shots },
      { mode: 'vs_bot', botLevel: 'easy' },
    );
    const result = nextTurn(caps, match, 0, quiet, () => 0);
    expect(result.ok && result.save).toMatchObject({
      status: 'finished',
      result: 'draw',
      state: { shots: 60 },
    });
    expect(result.ok && result.save.moves).toHaveLength(60 - shots);
  }
});

it('limits the bot reply after a human goal and replays the predicted formation', () => {
  const match = gameOf(placed(0, 1234), { mode: 'vs_bot', botLevel: 'hard' });
  const state = match.state;
  state.shots = 2;
  state.isKickoff = false;
  state.ball = { x: 300, y: 120 };
  state.caps[0] = { x: 300, y: 250 };
  state.caps[5] = { x: 60, y: 72 };
  state.caps[6] = { x: 60, y: 160 };
  state.caps[7] = { x: 540, y: 160 };
  const move = { cap: 0, dx: 0, dy: -720 };
  const prediction = caps.applyMove(state, 0, move);
  if (!prediction.ok) throw Error(prediction.reason);
  const result = nextTurn(caps, match, 0, move);
  if (!result.ok) throw Error(result.error);
  const last = result.save.state.last as LastShot;
  expect(result.save.state.score).toEqual([1, 0]);
  expect(last.before).toEqual({ caps: prediction.state.caps, ball: prediction.state.ball });
  expect(Math.hypot(last.dx, last.dy)).toBeLessThanOrEqual(460);
  expect(result.save.state.isKickoff).toBe(false);
});
it('saves the human formation and the bot’s in one change, then waits for the human kick-off', () => {
  const match = gameOf(caps.initialState(0, undefined, 1234), {
    mode: 'vs_bot',
    botLevel: 'easy',
  });
  const result = nextTurn(caps, match, 0, { formation: 'attacking' }, () => 0.99);
  if (!result.ok) throw Error(result.error);
  expect(result.save.moves).toEqual([
    { seat: 0, move: { formation: 'attacking' } },
    { seat: 1, move: { formation: 'diamond' } },
  ]);
  const { state } = result.save;
  expect(state.formations).toEqual(['attacking', 'diamond']);
  expect(state.caps).toHaveLength(10);
  expect(state.turn).toBe(0);
  expect(state.isKickoff).toBe(true);
  expect(caps.awaiting(state)).toEqual([0]);
});
it('does not reply to a final human shot', () => {
  const match = gameOf(placed(0), { mode: 'vs_bot', botLevel: 'hard' });
  match.state.score = [0, 1];
  match.state.shots = 59;
  match.state.isKickoff = false;
  const result = nextTurn(caps, match, 0, { cap: 3, dx: 50, dy: 0 });
  expect(result.ok && result.save).toMatchObject({
    status: 'finished',
    winnerSeat: 1,
    result: 'win',
    state: { score: [0, 1], shots: 60 },
  });
});
it('offers a human challenge, the bot and the competitive mode in groups; no clock inline', () => {
  expect(hasBot(capsGame)).toBe(true);
  const buttons = invitationKeyboard(
    capsGame,
    { ...game, status: 'waiting' },
    { competitive: true },
  ).inline_keyboard.flat();
  expect(buttons).toEqual([
    expect.objectContaining({ callback_data: expect.stringMatching(/^cfj:/) }),
    expect.objectContaining({ callback_data: expect.stringMatching(/^cfb:/) }),
    expect.objectContaining({ text: '⏱ Competitive' }),
  ]);
  const results = inlineResults(capsGame, link, 'Ada', 1);
  expect(results).toHaveLength(1);
  expect(JSON.stringify(results)).not.toContain('Competitive');
  expect(JSON.stringify(results)).toContain('cfi:b:1');
  expect(JSON.stringify(results)).toContain('cfi:j:1');
});
it('puts the bot first on the rematch it starts and names the level and the winner', () => {
  const vsBot: typeof game = {
    ...game,
    mode: 'vs_bot',
    botLevel: 'hard',
    round: 1,
    players: [
      game.players[0]!,
      { seat: 1, kind: 'bot', telegramUserId: null, displayName: '🤖 Bot' },
    ],
  };
  expect(gameText(vsBot)).toContain('🟠 🤖 Bot (Hard) vs 🔵 Ada');
  expect(
    gameText({
      ...vsBot,
      state: { ...game.state, score: [1, 2] },
      status: 'finished',
      winnerSeat: 1,
    }),
  ).toContain('🟠 2 – 1 🔵\nThe bot wins! 🤖');
});
it('shows the final score, winner and rematch with the same seat colours', () => {
  const end: typeof game = {
    ...game,
    status: 'finished',
    winnerSeat: 0,
    result: 'win',
    round: 1,
    state: { ...game.state, score: [2, 1] },
  };
  expect(gameText(end)).toContain('🟠 1 – 2 🔵');
  expect(gameText(end)).toContain('Ada wins!');
  expect(gameText({ ...end, winnerSeat: null, result: 'draw' })).toContain('Draw!');
  expect(JSON.stringify(miniAppGameKeyboard('cf', end, link))).toContain('cfr:');
});
it('says both players choose a formation during the setup, and never which', () => {
  expect(gameText(game)).toContain('Both players choose a formation, then first to 2 goals');
  const one = caps.applyMove(game.state, 0, { formation: 'attacking' });
  if (!one.ok) throw Error(one.reason);
  expect(gameText({ ...game, state: one.state })).not.toMatch(/attacking/i);
  const both = caps.applyMove(one.state, 1, { formation: 'diamond' });
  if (!both.ok) throw Error(both.reason);
  expect(gameText({ ...game, state: both.state })).toContain('Pull a cap back and release');
});
it('asks for formations in group reminders during the setup only', () => {
  const phrase = capsGame.noticePhrase!;
  expect(phrase(game.state, [0, 1])).toBe('choose your formations');
  const one = caps.applyMove(game.state, 0, { formation: 'attacking' });
  if (!one.ok) throw Error(one.reason);
  expect(phrase(one.state, [1])).toBe('choose your formation');
  expect(phrase(placed(0), [0])).toBeUndefined();
});
