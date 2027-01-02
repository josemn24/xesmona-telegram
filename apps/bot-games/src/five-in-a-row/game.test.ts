import { timeControlFor } from '@xesmona/games/clock';
import { applyMove, fiveInARow, initialState, type State } from '@xesmona/games/five-in-a-row';
import { expect, it } from 'vitest';
import { gameOf } from '../games/fixtures';
import { inlineResults } from '../games/inline';
import { invitationKeyboard, levelKeyboard, miniAppGameKeyboard } from '../games/keyboards';
import { chatView } from '../games/views';
import { nextRound, nextTurn } from '../games/turns';
import { fiveInARowGame, gameText } from './game';

const link = 'https://t.me/test_bot/games';
const game = gameOf(initialState(0), {
  gameType: 'five-in-a-row',
  round: 0,
  players: [
    { seat: 0, kind: 'human', displayName: 'Ada', telegramUserId: 1 },
    { seat: 1, kind: 'human', displayName: 'Ben', telegramUserId: 2 },
  ],
});
/** Black one stone from winning on cell 4, across the top. */
const almost = [0, 22, 1, 24, 2, 26, 3, 28].reduce((state: State, cell) => {
  const next = applyMove(state, state.turn, cell);
  if (!next.ok) throw new Error(next.reason);
  return next.state;
}, initialState(0));

it('is for two people or the bot, with a competitive mode in a group', () => {
  const waiting = { ...game, status: 'waiting' as const };
  const buttons = invitationKeyboard(fiveInARowGame, waiting, { competitive: true });
  expect(buttons.inline_keyboard.flat()).toEqual([
    expect.objectContaining({ callback_data: expect.stringMatching(/^c5j:/) }),
    expect.objectContaining({ callback_data: expect.stringMatching(/^c5b:/) }),
    expect.objectContaining({ callback_data: expect.stringMatching(/^c5c:/) }),
  ]);
  expect(levelKeyboard(fiveInARowGame, waiting).inline_keyboard.flat()).toHaveLength(3);
  const inline = JSON.stringify(inlineResults(fiveInARowGame, link, 'Ada', 1));
  expect(inline).toContain('c5i:j:1');
  expect(inline).toContain('c5i:b:1');
});

it('names Black first, and swaps the colours in the rematch', () => {
  expect(gameText(game)).toBe(
    'Five in a row\n⚫ Ada vs ⚪ Ben\n\nThe game is on: open it to play.',
  );
  const over = { ...game, status: 'finished', result: 'win', winnerSeat: 1 } as const;
  const { state } = nextRound(fiveInARow, over);
  expect(gameText({ ...game, round: 1, state })).toContain('⚫ Ben vs ⚪ Ada · round 2\n');
  expect(gameText({ ...game, status: 'expired' })).toContain('This game expired');
});

it('saves the winning stone, and says who won, with a rematch', () => {
  const turn = nextTurn(fiveInARow, { ...game, state: almost }, 0, { cell: 4 });
  if (!turn.ok) throw new Error(turn.reason);
  expect(turn.save).toMatchObject({ status: 'finished', result: 'win', winnerSeat: 0 });
  const { state } = turn.save;
  const won = { ...game, status: 'finished', result: 'win', winnerSeat: 0, state } as const;
  // Ada is still Black, although it would be Ben's turn.
  expect(gameText(won)).toBe('Five in a row\n⚫ Ada vs ⚪ Ben\n\nAda wins! 🎉');
  expect(JSON.stringify(miniAppGameKeyboard('c5', won, link))).toContain('c5r:');
  expect(gameText({ ...won, result: 'draw', winnerSeat: null })).toContain('\n\nDraw! 🤝');
});

it('shows the bot with its level', () => {
  const [ada] = game.players;
  const players = [
    ada!,
    { seat: 1, kind: 'bot', displayName: 'Bot', telegramUserId: null },
  ] as const;
  const vsBot = { ...game, mode: 'vs_bot', botLevel: 'hard', players: [...players] } as const;
  expect(gameText(vsBot as never)).toContain('⚫ Ada vs ⚪ Bot (Hard)');
  expect(gameText({ ...vsBot, status: 'finished', winnerSeat: 1 } as never)).toContain(
    'The bot wins! 🤖',
  );
});

it('plays 3+2 in competitive mode, where running out of time loses', () => {
  const timeControl = timeControlFor('five-in-a-row')!;
  const clock = {
    timeControl,
    ms: [180_000, 180_000] as [number, number],
    runningSeat: null,
    since: null,
    pause: null,
    lobby: null,
    endReason: null,
  };
  const view = chatView(fiveInARowGame, link)!;
  expect(view({ ...game, status: 'waiting', mode: null, clock }).text).toContain(
    '⏱ Competitive · 3+2',
  );
  const { text, keyboard } = view({
    ...game,
    status: 'finished',
    result: 'win',
    winnerSeat: 1,
    clock: { ...clock, endReason: 'flag' },
  });
  expect(text).toContain('⏱ Ben won on time.');
  expect(text).toContain('Start another with /five.');
  expect(JSON.stringify(keyboard)).not.toContain('c5r:');
});
