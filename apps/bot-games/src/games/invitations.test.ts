// The shared invitation code without a database: buttons, texts and inline results of every game
// in the bot's list. The handlers themselves are covered by tic-tac-toe/handlers.db.test.ts.
import type { Seat, TurnState } from '@xesmona/games';
import { timeControlFor, type ClockSnapshot } from '@xesmona/games/clock';
import type { InlineKeyboard } from 'grammy';
import { describe, expect, it } from 'vitest';
import { CHAT_GAMES, MINIAPP_GAMES } from '../catalog';
import { capsGame } from '../caps/game';
import { dotsAndBoxesGame } from '../dots-and-boxes/game';
import { fleetGame } from '../fleet/game';
import { fourInARowGame } from '../four-in-a-row/game';
import { rockPaperScissorsGame } from '../rock-paper-scissors/game';
import { ticTacToeGame } from '../tic-tac-toe/game';
import { wallRaceGame } from '../wall-race/game';
import { wallsGame } from '../walls/game';
import { CALLBACK_DATA_MAX_BYTES } from './callback';
import { gameOf, ticTacToeWithoutBot } from './fixtures';
import type { ChatGame } from './chat-game';
import { inlineResults, matchesInlineQuery } from './inline';
import {
  inlineInvitationKeyboard,
  inlineLevelKeyboard,
  invitationKeyboard,
  levelKeyboard,
} from './keyboards';
import { chatView } from './views';
import type { Game } from './model';
import {
  expiredInvitationText,
  invitationText,
  levelText,
  noMiniAppText,
  ownGameText,
  startLine,
} from './texts';

const MINIAPP_URL = 'https://t.me/test_bot/games';
const ID = '3f2b8c1e-9a4d-4e7b-8c21-5d6f7a8b9c0d';
const HEX = '3f2b8c1e9a4d4e7b8c215d6f7a8b9c0d';
const ADA = { seat: 0, kind: 'human', telegramUserId: 1, displayName: 'Ada' } as const;

/** Every button's callback_data or url, in order. */
const buttons = (keyboard: InlineKeyboard) =>
  keyboard.inline_keyboard
    .flat()
    .map((b) => ('callback_data' in b ? b.callback_data : 'url' in b ? b.url : b.text));

const gameFor = (game: ChatGame<TurnState>, fields: Partial<Game<TurnState>> = {}) =>
  gameOf(game.engine.initialState(0), { gameType: game.engine.type, id: ID, ...fields });

describe('callback data', () => {
  it('keeps the formats of buttons already in chats', () => {
    const invitation = gameFor(ticTacToeGame, { status: 'waiting', version: 7 });
    expect(buttons(invitationKeyboard(ticTacToeGame, invitation))).toEqual([
      `ttj:${HEX}:7`,
      `ttb:${HEX}:7`,
    ]);
    expect(buttons(levelKeyboard(fourInARowGame, invitation))).toEqual([
      `c4l:${HEX}:e:7`,
      `c4l:${HEX}:n:7`,
      `c4l:${HEX}:h:7`,
    ]);
    expect(buttons(inlineInvitationKeyboard(fourInARowGame, 42))).toEqual(['c4i:j:42', 'c4i:b:42']);
    expect(buttons(inlineLevelKeyboard(ticTacToeGame, 42))).toEqual([
      'tti:e:42',
      'tti:n:42',
      'tti:h:42',
    ]);
    const over = gameFor(fourInARowGame, { status: 'finished', mode: 'pvp', version: 9 });
    expect(
      buttons(chatView<TurnState>(fourInARowGame, MINIAPP_URL)?.(over).keyboard ?? fail()),
    ).toEqual([`c4r:${HEX}:9`, `${MINIAPP_URL}?startapp=${HEX}`]);
  });

  it.each(CHAT_GAMES.map((game) => [game.engine.type, game] as const))(
    '%s stays within 64 bytes at the largest version and user id',
    (_type, game) => {
      const version = 2_147_483_647;
      const creator = Number.MAX_SAFE_INTEGER;
      const view = chatView(game, MINIAPP_URL) ?? fail();
      const waiting = gameFor(game, { status: 'waiting', mode: null, version });
      const keyboards = [
        invitationKeyboard(game, waiting, { competitive: true }),
        levelKeyboard(game, waiting),
        inlineInvitationKeyboard(game, creator),
        inlineLevelKeyboard(game, creator),
        view(gameFor(game, { status: 'playing', version })).keyboard,
        view(gameFor(game, { status: 'expired', version })).keyboard,
      ];
      const data = keyboards.flatMap(buttons).filter((d) => !d.startsWith('https://'));
      expect(data.length).toBeGreaterThan(8);
      for (const d of data) {
        expect(Buffer.byteLength(d, 'utf8')).toBeLessThanOrEqual(CALLBACK_DATA_MAX_BYTES);
      }
    },
  );
});

describe('texts', () => {
  it('are the same as before the invitation code was shared', () => {
    expect(invitationText(ticTacToeGame, 'Ada')).toBe(
      "Ada wants to play tic-tac-toe. Who's in?\n\nOr play against the bot.",
    );
    expect(levelText(ticTacToeGame, 'Ada')).toBe(
      'Ada is playing tic-tac-toe vs the bot.\nPick a level:',
    );
    expect(expiredInvitationText(ticTacToeGame)).toBe(
      'This tic-tac-toe invitation expired: nobody joined. Send /three for a new one.',
    );
    expect(startLine(ticTacToeGame)).toBe(
      '/three: tic-tac-toe here, against a friend or against me',
    );
    expect(ownGameText(ticTacToeGame)).toBe(
      'You created this game: wait for someone to join, or play vs the bot.',
    );

    expect(invitationText(fourInARowGame, 'Ada')).toBe(
      "Ada wants to play Four in a row. Who's in?\n\nOr play against the bot.",
    );
    expect(levelText(fourInARowGame, 'Ada')).toBe(
      'Ada is playing Four in a row vs the bot.\nPick a level:',
    );
    expect(expiredInvitationText(fourInARowGame)).toBe(
      'This Four in a row invitation expired: nobody joined. Send /four for a new one.',
    );
    expect(noMiniAppText(fourInARowGame)).toBe(
      'Four in a row is played in the Mini App, which is not set up for this bot yet.',
    );
    expect(startLine(fourInARowGame)).toBe('/four: Four in a row in the Mini App');
  });

  it('show the invitation while waiting and the expired text for an unjoined invitation', () => {
    const view = chatView<TurnState>(ticTacToeGame, undefined) ?? fail();
    const waiting = view(gameFor(ticTacToeGame, { status: 'waiting', mode: null, players: [ADA] }));
    expect(waiting.text).toBe(invitationText(ticTacToeGame, 'Ada'));
    const expired = view(gameFor(ticTacToeGame, { status: 'expired', mode: null }));
    expect(expired).toMatchObject({ text: expiredInvitationText(ticTacToeGame) });
    expect(buttons(expired.keyboard)).toEqual([]);
  });
});

describe('inline results', () => {
  it('offer one challenge per game, with ids unique across games', () => {
    const results = CHAT_GAMES.flatMap((game) => inlineResults(game, MINIAPP_URL, 'Ada', 42));
    expect(results).toMatchObject([
      {
        id: 'tt-challenge',
        title: 'Tic-tac-toe',
        description: 'Challenge someone or play vs the bot',
      },
      {
        id: 'c4-challenge',
        title: 'Four in a row',
        description: 'Challenge someone or play vs the bot',
      },
      {
        id: 'wl-challenge',
        title: 'Walls',
        description: 'Challenge someone or play vs the bot',
      },
      {
        id: 'wr-challenge',
        title: 'Wall Race',
        description: 'Challenge someone or play vs the bot',
      },
      {
        id: 'rp-challenge',
        title: 'Rock, paper, scissors',
        description: 'Challenge someone or play vs the bot',
      },
      {
        id: 'db-challenge',
        title: 'Dots and boxes',
        description: 'Challenge someone or play vs the bot',
      },
      {
        id: 'sf-challenge',
        title: 'Sink the Fleet',
        description: 'Challenge someone or play vs the bot',
      },
      {
        id: 'cf-challenge',
        title: 'Cap Football',
        description: 'Challenge someone or play vs the bot',
      },
      {
        id: 'cs-challenge',
        title: 'Cap Sumo',
        description: 'Challenge someone or play vs the bot',
      },
      { id: 'cg-challenge', title: 'Cap Golf' },
      {
        id: 'ch-challenge',
        title: 'Chess',
        description: 'Challenge someone or play vs the bot',
      },
      {
        id: 'c5-challenge',
        title: 'Five in a row',
        description: 'Challenge someone or play vs the bot',
      },
    ]);
    expect(results).toHaveLength(12);
  });

  it('carry a tip to use the command when asked from a group, for Mini App games only', () => {
    const tip = 'Tip: send /four in this group to get turn reminders.';
    for (const chatType of ['group', 'supergroup']) {
      const [challenge] = inlineResults(fourInARowGame, MINIAPP_URL, 'Ada', 42, chatType);
      expect(challenge).toMatchObject({
        description: tip,
        input_message_content: {
          message_text: `${invitationText(fourInARowGame, 'Ada')}\n\n${tip}`,
        },
      });
    }
    for (const chatType of ['private', 'sender', undefined]) {
      expect(inlineResults(fourInARowGame, MINIAPP_URL, 'Ada', 42, chatType)).toEqual(
        inlineResults(fourInARowGame, MINIAPP_URL, 'Ada', 42),
      );
    }
    // In-chat games get no notices, so no tip either.
    expect(inlineResults(ticTacToeGame, MINIAPP_URL, 'Ada', 42, 'group')).toEqual(
      inlineResults(ticTacToeGame, MINIAPP_URL, 'Ada', 42),
    );
  });

  it('leave out a Mini App game when there is no Mini App', () => {
    expect(chatView(fourInARowGame, undefined)).toBeUndefined();
    expect(inlineResults(fourInARowGame, undefined, 'Ada', 42)).toEqual([]);
    expect(inlineResults(ticTacToeGame, undefined, 'Ada', 42)).toHaveLength(1);
  });
});

describe('a game without a bot', () => {
  const noBot: ChatGame<TurnState> = { ...ticTacToeGame, engine: ticTacToeWithoutBot };

  it('offers only "Join", in the chat and inline', () => {
    const invitation = gameFor(noBot, { status: 'waiting', version: 7 });
    expect(buttons(invitationKeyboard(noBot, invitation))).toEqual([`ttj:${HEX}:7`]);
    expect(buttons(inlineInvitationKeyboard(noBot, 42))).toEqual(['tti:j:42']);
    expect(inlineResults(noBot, undefined, 'Ada', 42).map((r) => r.id)).toEqual(['tt-challenge']);
  });

  it('does not mention the bot', () => {
    expect(invitationText(noBot, 'Ada')).toBe("Ada wants to play tic-tac-toe. Who's in?");
    expect(ownGameText(noBot)).toBe('You created this game: wait for someone to join.');
    expect(startLine(noBot)).toBe('/three: tic-tac-toe here');
  });
});

describe('a game with one bot level', () => {
  const oneLevel: ChatGame<TurnState> = { ...ticTacToeGame, botLevels: ['easy'] };

  it('starts inline vs bot with a single button and offers only that level', () => {
    const invitation = gameFor(oneLevel, { status: 'waiting', version: 7 });
    expect(buttons(invitationKeyboard(oneLevel, invitation))).toEqual([
      `ttj:${HEX}:7`,
      `ttb:${HEX}:7`,
    ]);
    expect(buttons(levelKeyboard(oneLevel, invitation))).toEqual([`ttl:${HEX}:e:7`]);
    const start = inlineLevelKeyboard(oneLevel, 42);
    expect(buttons(start)).toEqual(['tti:e:42']);
    expect(start.inline_keyboard[0]?.[0]?.text).toBe('🤖 Start');
  });

  it('does not ask for a level', () => {
    expect(levelText(oneLevel, 'Ada')).toBe('Ada is playing tic-tac-toe vs the bot.');
  });
});

describe('Walls', () => {
  const BEN = { seat: 1, kind: 'human', telegramUserId: 2, displayName: 'Ben' } as const;
  const view = chatView<TurnState>(wallsGame, MINIAPP_URL) ?? fail();
  const walls = (fields: Partial<Game<TurnState>>) =>
    gameFor(wallsGame, { players: [ADA, BEN], round: 0, ...fields });

  it('is offered in chats and served by the Mini App API', () => {
    expect(CHAT_GAMES).toContain(wallsGame);
    expect(MINIAPP_GAMES.map((engine) => engine.type)).toContain('walls');
    expect(startLine(wallsGame)).toBe('/walls: Walls in the Mini App');
    expect(invitationText(wallsGame, 'Ada')).toBe(
      "Ada wants to play Walls. Who's in?\n\nOr play against the bot.",
    );
  });

  it('offers "Join" and "Play vs bot" with the three levels', () => {
    const invitation = gameFor(wallsGame, { status: 'waiting', version: 7 });
    expect(buttons(invitationKeyboard(wallsGame, invitation))).toEqual([
      `wlj:${HEX}:7`,
      `wlb:${HEX}:7`,
    ]);
    expect(buttons(levelKeyboard(wallsGame, invitation))).toEqual([
      `wll:${HEX}:e:7`,
      `wll:${HEX}:n:7`,
      `wll:${HEX}:h:7`,
    ]);
    expect(buttons(inlineInvitationKeyboard(wallsGame, 42))).toEqual(['wli:j:42', 'wli:b:42']);
  });

  it('shows the players and a link to the Mini App while playing', () => {
    const playing = view(walls({ status: 'playing' }));
    expect(playing.text).toBe('Walls\n⚪ Ada vs ⚫ Ben\n\nThe game is on: open it to play.');
    expect(buttons(playing.keyboard)).toEqual([`${MINIAPP_URL}?startapp=${HEX}`]);
  });

  it('shows the winner, a rematch and the board once over', () => {
    const over = view(
      walls({ status: 'finished', result: 'win', winnerSeat: 1, round: 1, version: 9 }),
    );
    expect(over.text).toBe('Walls\n⚫ Ben vs ⚪ Ada · round 2\n\n🏁 Ben wins!');
    expect(buttons(over.keyboard)).toEqual([`wlr:${HEX}:9`, `${MINIAPP_URL}?startapp=${HEX}`]);
    expect(view(walls({ status: 'expired' })).text).toBe(
      'Walls\n⚪ Ada vs ⚫ Ben\n\nThis game expired: nobody played for a week.',
    );
  });
});

describe('Wall Race', () => {
  const BEN = { seat: 1, kind: 'human', telegramUserId: 2, displayName: 'Ben' } as const;
  const view = chatView<TurnState>(wallRaceGame, MINIAPP_URL) ?? fail();
  const race = (fields: Partial<Game<TurnState>>) =>
    gameFor(wallRaceGame, { players: [ADA, BEN], round: 0, ...fields });

  it('is offered in chats and served by the Mini App API', () => {
    expect(CHAT_GAMES).toContain(wallRaceGame);
    expect(MINIAPP_GAMES.map((engine) => engine.type)).toContain('wall-race');
    expect(startLine(wallRaceGame)).toBe('/wallsrace: Wall Race in the Mini App');
    expect(invitationText(wallRaceGame, 'Ada')).toBe(
      "Ada wants to play Wall Race. Who's in?\n\nOr play against the bot.",
    );
  });

  it('offers "Join" and "Play vs bot" with the three levels', () => {
    const invitation = gameFor(wallRaceGame, { status: 'waiting', version: 7 });
    expect(buttons(invitationKeyboard(wallRaceGame, invitation))).toEqual([
      `wrj:${HEX}:7`,
      `wrb:${HEX}:7`,
    ]);
    expect(buttons(levelKeyboard(wallRaceGame, invitation))).toEqual([
      `wrl:${HEX}:e:7`,
      `wrl:${HEX}:n:7`,
      `wrl:${HEX}:h:7`,
    ]);
    expect(buttons(inlineInvitationKeyboard(wallRaceGame, 42))).toEqual(['wri:j:42', 'wri:b:42']);
  });

  it("uses Walls' texts with its own name and result", () => {
    expect(view(race({ status: 'playing' })).text).toBe(
      'Wall Race\n⚪ Ada vs ⚫ Ben\n\nThe game is on: open it to play.',
    );
    const over = view(
      race({ status: 'finished', result: 'win', winnerSeat: 0, round: 1, version: 9 }),
    );
    expect(over.text).toBe('Wall Race\n⚫ Ben vs ⚪ Ada · round 2\n\n🏁 Ada wins the race!');
    expect(buttons(over.keyboard)).toEqual([`wrr:${HEX}:9`, `${MINIAPP_URL}?startapp=${HEX}`]);
  });
});

describe('Rock, paper, scissors', () => {
  const BOT = { seat: 1, kind: 'bot', telegramUserId: null, displayName: '🤖 Bot' } as const;
  const view = chatView<TurnState>(rockPaperScissorsGame, undefined) ?? fail();
  const rps = (state: object, fields: Partial<Game<TurnState>> = {}) =>
    gameFor(rockPaperScissorsGame, {
      players: [ADA, BOT],
      round: 0,
      version: 3,
      ...fields,
      state: { ...rockPaperScissorsGame.engine.initialState(0), ...state },
    });

  it('is played in the chat with a single bot level', () => {
    expect(CHAT_GAMES).toContain(rockPaperScissorsGame);
    expect(MINIAPP_GAMES.map((engine) => engine.type)).not.toContain('rock-paper-scissors');
    expect(startLine(rockPaperScissorsGame)).toBe(
      '/rps: rock, paper, scissors here, against a friend or against me',
    );
  });

  it('carries the throw number, not the version, on its hand buttons', () => {
    const playing = view(rps({ attempt: 2 }));
    expect(buttons(playing.keyboard)).toEqual([
      `rpm:${HEX}:0:2`,
      `rpm:${HEX}:1:2`,
      `rpm:${HEX}:2:2`,
    ]);
  });

  it('shows the bot winning, and a rematch once over or expired', () => {
    const over = view(rps({ hands: ['scissors', 'rock'] }, { status: 'finished' }));
    expect(over.text).toBe('✊✋✌️ Ada vs 🤖 Bot\n\nAda ✌️ vs ✊ 🤖 Bot\nThe bot wins! 🤖');
    expect(buttons(over.keyboard)).toEqual([`rpr:${HEX}:3`]);
    const expired = view(rps({}, { status: 'expired' }));
    expect(expired.text).toBe(
      '✊✋✌️ Ada vs 🤖 Bot\n\nThis game expired: nobody played for a week.',
    );
    expect(buttons(expired.keyboard)).toEqual([`rpr:${HEX}:3`]);
  });
});

describe('Dots and boxes', () => {
  const BOT = { seat: 1, kind: 'bot', telegramUserId: null, displayName: '🤖 Bot' } as const;
  const view = chatView<TurnState>(dotsAndBoxesGame, MINIAPP_URL) ?? fail();
  const boxes = (fields: Partial<Game<TurnState>>, owners?: number[]) =>
    gameFor(dotsAndBoxesGame, {
      players: [ADA, BOT],
      mode: 'vs_bot',
      botLevel: 'hard',
      round: 0,
      version: 3,
      ...fields,
      state: {
        ...dotsAndBoxesGame.engine.initialState(0),
        ...(owners ? { lines: Array(31).fill(true), boxes: owners } : {}),
      },
    });

  it('is offered in chats with /boxes and served by the Mini App API', () => {
    expect(CHAT_GAMES).toContain(dotsAndBoxesGame);
    expect(MINIAPP_GAMES.map((engine) => engine.type)).toContain('dots-and-boxes');
    expect(startLine(dotsAndBoxesGame)).toBe('/boxes: Dots and boxes in the Mini App');
    expect(chatView(dotsAndBoxesGame, undefined)).toBeUndefined();
  });

  it('shows the players and a link to the Mini App while playing', () => {
    const playing = view(boxes({ status: 'playing' }));
    expect(playing.text).toBe(
      'Dots and boxes\n🟥 Ada vs 🟦 🤖 Bot (Hard)\n\nThe game is on: open it to play.',
    );
    expect(buttons(playing.keyboard)).toEqual([`${MINIAPP_URL}?startapp=${HEX}`]);
  });

  it('shows the final score and the result, with a rematch', () => {
    const draw = view(
      boxes({ status: 'finished', result: 'draw' }, [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]),
    );
    expect(draw.text).toBe('Dots and boxes\n🟥 Ada vs 🟦 🤖 Bot (Hard)\n\n🟥 6 – 6 🟦\nDraw! 🤝');
    expect(buttons(draw.keyboard)).toEqual([`dbr:${HEX}:3`, `${MINIAPP_URL}?startapp=${HEX}`]);
    const lost = view(
      boxes(
        { status: 'finished', result: 'win', winnerSeat: 1 },
        [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1],
      ),
    );
    expect(lost.text).toBe(
      'Dots and boxes\n🟥 Ada vs 🟦 🤖 Bot (Hard)\n\n🟥 5 – 7 🟦\nThe bot wins! 🤖',
    );
  });
});

function fail(): never {
  throw new Error('expected a value');
}

describe('competitive mode (ADR 0019)', () => {
  const BEN = { seat: 1, kind: 'human', telegramUserId: 2, displayName: 'Ben' } as const;
  const GROUP = { chatId: -100, messageId: 5, threadId: null };
  const walls = chatView<TurnState>(wallsGame, MINIAPP_URL) ?? fail();
  const fleet = chatView<TurnState>(fleetGame, MINIAPP_URL) ?? fail();
  const link = `${MINIAPP_URL}?startapp=${HEX}`;

  const clock = (fields: Partial<ClockSnapshot> = {}): ClockSnapshot => ({
    timeControl: timeControlFor('walls') ?? fail(),
    ms: [300_000, 300_000],
    runningSeat: null,
    since: null,
    pause: null,
    lobby: null,
    endReason: null,
    ...fields,
  });
  const lobby = (ready: Seat[] = []) => clock({ lobby: { ready, deadline: 0 } });
  const competitive = (game: ChatGame<TurnState>, fields: Partial<Game<TurnState>>) =>
    gameFor(game, { players: [ADA, BEN], round: 0, message: GROUP, ...fields });

  it('offers the toggle only in groups, for games with a preset', () => {
    const waiting = gameFor(wallsGame, { status: 'waiting', mode: null, version: 3 });
    expect(buttons(invitationKeyboard(wallsGame, waiting))).toEqual([
      `wlj:${HEX}:3`,
      `wlb:${HEX}:3`,
    ]);
    expect(buttons(invitationKeyboard(wallsGame, waiting, { competitive: true }))).toEqual([
      `wlj:${HEX}:3`,
      `wlb:${HEX}:3`,
      `wlc:${HEX}:3`,
    ]);
    const ttt = gameFor(ticTacToeGame, { status: 'waiting', mode: null });
    expect(buttons(invitationKeyboard(ticTacToeGame, ttt, { competitive: true }))).toHaveLength(2);
  });

  it('labels the toggle with the mode it switches to, and shows the preset', () => {
    const label = (game: Game<TurnState>) =>
      walls(game)
        .keyboard.inline_keyboard.flat()
        .map((b) => b.text);
    const casual = gameFor(wallsGame, { status: 'waiting', mode: null, players: [ADA] });
    const inGroup = { ...casual, message: GROUP };
    expect(label(casual)).not.toContain('⏱ Competitive');
    expect(label(inGroup)).toContain('⏱ Competitive');
    const timed = { ...inGroup, clock: clock() };
    expect(label(timed)).toContain('⏱ Casual');
    expect(walls(timed).text).toBe(
      "Ada wants to play Walls. Who's in?\n⏱ Competitive · 3+2\n\nOr play against the bot.",
    );
  });

  it('shows a ready lobby and a setup lobby with only the Open game button', () => {
    const ready = walls(competitive(wallsGame, { status: 'lobby', clock: lobby() }));
    expect(ready.text).toBe(
      'Walls · ⏱ Competitive · 3+2\nAda vs Ben\n\nWaiting for both players to be ready · 2 min',
    );
    expect(buttons(ready.keyboard)).toEqual([link]);
    const setup = fleet(
      competitive(fleetGame, {
        status: 'playing',
        clock: { ...lobby([1]), timeControl: timeControlFor('fleet') ?? fail() },
      }),
    );
    expect(setup.text).toContain('Waiting for both players to place their fleets · 2 min');
    expect(setup.text).toContain('⏱ Competitive · 2+2');
  });

  it('adds the preset in play and how the game ended, with no Rematch', () => {
    const playing = walls(competitive(wallsGame, { status: 'playing', clock: clock() }));
    expect(playing.text).toMatch(/\n\n⏱ Competitive · 3\+2$/);

    const flagged = walls(
      competitive(wallsGame, {
        status: 'finished',
        result: 'win',
        winnerSeat: 1,
        clock: clock({ endReason: 'flag' }),
      }),
    );
    expect(flagged.text).toMatch(/\n\n⏱ Ben won on time\.\nStart another with \/walls\.$/);
    expect(buttons(flagged.keyboard)).toEqual([link]);

    const cancelled = walls(
      competitive(wallsGame, { status: 'expired', clock: clock({ endReason: 'cancelled' }) }),
    );
    expect(cancelled.text).toBe(
      "Walls\nAda vs Ben\n\nNot started: a player wasn't ready. Start another with /walls.",
    );
    expect(buttons(cancelled.keyboard)).toEqual([link]);
  });

  // ADR 0024: Cap Football's setup lobby is its formations, and a timeout gives a goal.
  it("words Cap Football's setup lobby and a match decided by a goal on time", () => {
    const caps = chatView<TurnState>(capsGame, MINIAPP_URL) ?? fail();
    const timeControl = timeControlFor('caps') ?? fail();
    const setup = caps(
      competitive(capsGame, { status: 'playing', clock: { ...lobby([0]), timeControl } }),
    );
    expect(setup.text).toContain('Waiting for both players to choose their formations · 2 min');
    expect(setup.text).toContain('⏱ Competitive · 3+2');

    // The invitation states the rule before anyone joins; other presets have none.
    const invited = caps(
      gameFor(capsGame, {
        status: 'waiting',
        mode: null,
        players: [ADA],
        message: GROUP,
        clock: clock({ timeControl }),
      }),
    );
    expect(invited.text).toContain(
      '⏱ Competitive · 3+2\nOut of time: a goal for the opponent, then +30 s each.',
    );
    const walled = walls(gameFor(wallsGame, { status: 'waiting', mode: null, clock: clock() }));
    expect(walled.text).not.toContain('Out of time');

    const start = capsGame.engine.initialState(0) as unknown as { score: [number, number] };
    const decided = caps(
      competitive(capsGame, {
        status: 'finished',
        result: 'win',
        winnerSeat: 1,
        state: { ...start, score: [1, 2] } as unknown as TurnState,
        clock: clock({ timeControl, endReason: 'flag' }),
      }),
    );
    expect(decided.text).toContain('Ben wins! 🎉');
    expect(decided.text).toMatch(
      /\n\n⏱ The deciding goal came from a timeout\.\nStart another with \/caps\.$/,
    );
    expect(decided.text).not.toContain('won on time');
  });
});

describe('inline query matching', () => {
  const matching = (query: string) =>
    CHAT_GAMES.filter((game) => matchesInlineQuery(game, query)).map((game) => game.command);

  it('matches every game when nothing is typed', () => {
    expect(matching('')).toHaveLength(CHAT_GAMES.length);
    expect(matching('   ')).toHaveLength(CHAT_GAMES.length);
  });

  it('matches word starts in the name, the command and the aliases', () => {
    expect(matching('wall')).toEqual(['walls', 'wallsrace']);
    expect(matching('race')).toEqual(['wallsrace']);
    expect(matching('Tic Tac')).toEqual(['three']);
    expect(matching('three')).toEqual(['three']);
    expect(matching('play')).toEqual(['three']);
    expect(matching('rock paper')).toEqual(['rps']);
    expect(matching('boxes')).toEqual(['boxes']);
    expect(matching('fleet')).toEqual(['fleet']);
  });

  it('ignores case, accents and punctuation, and needs every word', () => {
    expect(matching('FOUR')).toEqual(['four']);
    expect(matching('fóur, row')).toEqual(['four']);
    expect(matching('four walls')).toEqual([]);
    expect(matching('petanque')).toEqual([]);
  });
});
