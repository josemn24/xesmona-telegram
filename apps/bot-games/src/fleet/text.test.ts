import { fleet, shipCells, type Ship, type State } from '@xesmona/games/fleet';
import { describe, expect, it } from 'vitest';
import { gameOf } from '../games/fixtures';
import { BOT_PLAYER_NAME } from '../games/model';
import { gameText } from './text';

const HUMAN: Ship[] = [
  { cell: 0, length: 4, vertical: false },
  { cell: 16, length: 3, vertical: false },
  { cell: 32, length: 3, vertical: false },
  { cell: 48, length: 2, vertical: false },
];
const BOT: Ship[] = [
  { cell: 7, length: 4, vertical: true },
  { cell: 5, length: 3, vertical: true },
  { cell: 3, length: 3, vertical: true },
  { cell: 1, length: 2, vertical: true },
];
const players = [
  { seat: 0, kind: 'human', telegramUserId: 1, displayName: 'Ada' },
  { seat: 1, kind: 'bot', telegramUserId: null, displayName: BOT_PLAYER_NAME },
] as const;

describe('gameText', () => {
  it('shows the bot with its level while the game is on', () => {
    const game = gameOf<State>(fleet.initialState(0), {
      round: 0,
      mode: 'vs_bot',
      botLevel: 'hard',
      players: [...players],
    });
    expect(gameText(game)).toBe(
      'Sink the Fleet\n🚢 Ada vs 🤖 Bot (Hard)\n\nThe game is on: open it to play.',
    );
  });

  it('says the bot won, with its ships afloat and each side’s hits', () => {
    const state: State = {
      fleets: [HUMAN, BOT],
      shots: [[63, 1], HUMAN.flatMap(shipCells)],
      starting: 0,
      turn: 1,
    };
    const game = gameOf(state, {
      round: 0,
      mode: 'vs_bot',
      botLevel: 'normal',
      status: 'finished',
      result: 'win',
      winnerSeat: 1,
      players: [...players],
    });
    expect(gameText(game)).toBe(
      'Sink the Fleet\n🚢 Ada vs 🤖 Bot (Normal)\n\nThe bot wins with 4 ships afloat! 🤖\nHits: 12/12 vs 1/2',
    );
  });
});
