// Who may do what with an invitation or a finished game (ADR 0005, ADR 0019). Pure: the handlers
// (./invitations) turn a refusal into a Telegram answer, and the database still decides races.
// The order of the checks matters: the first refusal is the one the player is told about.
import { humanSeat, type Game } from './model';

export type InvitationRefusal =
  /** Somebody joined already, or it expired. */
  | 'started'
  | 'only_creator'
  | 'own_game'
  /** The button is from an older version of the game. */
  | 'stale'
  | 'not_player'
  | 'not_over'
  | 'no_rematch';

export type RuleResult<Reason extends InvitationRefusal> =
  { ok: true } | { ok: false; reason: Reason };

const refused = <Reason extends InvitationRefusal>(reason: Reason) =>
  ({ ok: false, reason }) as const;

/** What only the invitation's creator may do while it waits: switch its mode, play vs bot. */
export function checkCreatorAction(
  game: Game<unknown>,
  userId: number,
  version: number,
): RuleResult<'started' | 'only_creator' | 'stale'> {
  if (game.status !== 'waiting') return refused('started');
  if (game.createdBy !== userId) return refused('only_creator');
  if (game.version !== version) return refused('stale');
  return { ok: true };
}

/** Joining an invitation: anyone but its creator. */
export function checkJoin(
  game: Game<unknown>,
  userId: number,
  version: number,
): RuleResult<'started' | 'own_game' | 'stale'> {
  if (game.status !== 'waiting') return refused('started');
  if (game.createdBy === userId) return refused('own_game');
  if (game.version !== version) return refused('stale');
  return { ok: true };
}

/** A new round of a game that is over, asked for by one of its players. */
export function checkRematch(
  game: Game<unknown>,
  userId: number,
  version: number,
): RuleResult<'not_player' | 'stale' | 'not_over' | 'no_rematch'> {
  if (humanSeat(game, userId) === undefined) return refused('not_player');
  if (game.version !== version) return refused('stale');
  if (game.status !== 'finished' && game.status !== 'expired') return refused('not_over');
  // Each competitive game is its own agreement (ADR 0019); `save_game` refuses it too.
  if (game.clock) return refused('no_rematch');
  return { ok: true };
}
