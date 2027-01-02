// A game's chat message for any status: the invitation, a competitive game's lobby and footer
// (ADR 0019), and the game's own message once started.
import type { Seat, TurnState } from '@xesmona/games';
import {
  formatTimeControl,
  lobbyKind,
  timeoutRuleFor,
  type ClockSnapshot,
} from '@xesmona/games/clock';
import { InlineKeyboard } from 'grammy';
import type { ChatGame } from './chat-game';
import { inGroup, invitationKeyboard, miniAppGameKeyboard, miniAppGameLink } from './keyboards';
import type { Game } from './model';
import type { GameView } from './render';
import {
  cancelledText,
  competitiveLine,
  decidedOnTimeText,
  expiredInvitationText,
  invitationText,
  lobbyText,
  playAgainHint,
  wonOnTimeText,
} from './texts';

/**
 * The game's chat message for any status, or undefined when the game can't be played here (a
 * Mini App game without a Mini App URL). Also used by the render worker.
 */
export function chatView<State extends TurnState>(
  game: ChatGame<State>,
  miniAppUrl: string | undefined,
): ((current: Game<State>) => GameView) | undefined {
  const { play } = game;
  let started: (current: Game<State>) => GameView;
  if (!play.miniApp) started = (current) => play.view(current);
  else if (miniAppUrl) started = (current) => play.view(current, miniAppUrl);
  else return undefined;

  return (current) => {
    if (current.status === 'waiting') {
      return {
        text: invitationText(game, current.players[0]?.displayName ?? '?', current.clock),
        keyboard: invitationKeyboard(game, current, { competitive: inGroup(current) }),
      };
    }
    if (current.status === 'expired' && current.mode === null) {
      return { text: expiredInvitationText(game), keyboard: new InlineKeyboard() };
    }
    if (current.clock && miniAppUrl) {
      return competitiveView(game, current, current.clock, started, miniAppUrl);
    }
    return started(current);
  };
}

/**
 * A joined competitive game's message (ADR 0019): its lobby, a cancelled lobby, or the game's own
 * message with the preset in play and, once over, how it ended and how to play again.
 */
function competitiveView<State extends TurnState>(
  game: ChatGame<State>,
  current: Game<State>,
  clock: ClockSnapshot,
  started: (current: Game<State>) => GameView,
  miniAppUrl: string,
): GameView {
  const preset = formatTimeControl(clock.timeControl);
  const name = (seat: Seat) => current.players.find((p) => p.seat === seat)?.displayName ?? '…';
  const players = [name(0), name(1)] as const;
  if (clock.lobby) {
    return {
      text: lobbyText(
        game,
        preset,
        players,
        lobbyKind(game.engine) === 'setup' ? (game.setupLobby ?? 'finish their setup') : null,
      ),
      keyboard: new InlineKeyboard().url('🎮 Open game', miniAppGameLink(miniAppUrl, current.id)),
    };
  }
  if (clock.endReason === 'cancelled') {
    return {
      text: `${game.name}\n${players[0]} vs ${players[1]}\n\n${cancelledText(game)}`,
      keyboard: miniAppGameKeyboard(game.prefix, current, miniAppUrl),
    };
  }
  const view = started(current);
  const footer =
    current.status === 'playing'
      ? competitiveLine(preset)
      : [endedOnTimeText(game, current, clock, name), playAgainHint(game)]
          .filter(Boolean)
          .join('\n');
  return { ...view, text: `${view.text}\n\n${footer}` };
}

/** How the clock ended a game, or undefined when it didn't or the game's own message says it. */
function endedOnTimeText<State extends TurnState>(
  game: ChatGame<State>,
  { winnerSeat }: Game<State>,
  { endReason, timeControl }: ClockSnapshot,
  name: (seat: Seat) => string,
): string | undefined {
  if (endReason !== 'flag' || winnerSeat === null) return undefined;
  if (!timeoutRuleFor(game.engine, timeControl)) return wonOnTimeText(name(winnerSeat));
  // Running out of time gave the deciding goal (ADR 0024), not the game. Without time added it
  // ended the game, and the engine's state has the reason (chess, ADR 0026).
  return timeControl.timeoutBonusMs ? decidedOnTimeText : undefined;
}
