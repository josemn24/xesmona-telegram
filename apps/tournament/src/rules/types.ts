// The tournament's data model (ADR 0021): only facts and the organiser's decisions. Standings,
// statuses and the bracket are computed from these by the other modules in this folder.

/** The bot's games, by the command the home player sends in the group. */
export const GAMES = {
  four: { name: 'Four in a row', competitive: true },
  walls: { name: 'Walls', competitive: true },
  wallsrace: { name: 'Wall Race', competitive: true },
  boxes: { name: 'Dots and boxes', competitive: true },
  fleet: { name: 'Sink the Fleet', competitive: true },
  caps: { name: 'Cap Football', competitive: true },
  // In-chat games, with no competitive mode: only for tiebreak games, played casual.
  three: { name: 'Tic-tac-toe', competitive: false },
  rps: { name: 'Rock, paper, scissors', competitive: false },
} as const;

export type GameId = keyof typeof GAMES;
/** The games league and knockout matches use: the ones with a competitive mode (ADR 0019). */
export type CompetitiveGame = {
  [G in GameId]: (typeof GAMES)[G]['competitive'] extends true ? G : never;
}[GameId];

/** A side of a match: the home player sends the command and moves first. */
export type Side = 'home' | 'away';

/**
 * A league result: who won, a draw, or a forfeit decided by the organiser after the deadline,
 * naming who didn't show up (`both`: a loss for both).
 */
export type Result = Side | 'draw' | { noShow: Side | 'both' };

/** A start time as ISO 8601 with its offset, e.g. `2027-01-11T20:00:00+01:00`. */
export type StartTime = string;

/** A link to the game's message in the group (Telegram's "Copy link"). */
export type GameLink = `https://t.me/${string}`;

export interface Player<P extends string = string> {
  id: P;
  /** The name they show in Telegram, copied by hand. */
  name: string;
}

export interface Round {
  number: number;
  /** The game of every match in the round; none yet: "game to be announced". */
  game?: CompetitiveGame;
  /** When the round's matches start; none yet: "date to be confirmed". */
  start?: StartTime;
}

export interface Match<P extends string = string> {
  id: string;
  round: number;
  home: P;
  away: P;
  /** A start time for this match alone (a moved match); replaces its round's. */
  start?: StartTime;
  result?: Result;
  /**
   * When it was played, if later than its round: orders the latest results. Optional; without
   * it the match counts as played at its start time.
   */
  playedAt?: StartTime;
  link?: GameLink;
}

export type Stage = 'quarter' | 'semi' | 'final';
export type TieId = 'qf1' | 'qf2' | 'qf3' | 'qf4' | 'sf1' | 'sf2' | 'final';

export interface StageSettings {
  /** The game of every tie in the stage; none yet: "game to be announced". */
  game?: CompetitiveGame;
  start?: StartTime;
}

/** One game of a knockout tie, from the tie's point of view (home is the better-placed). */
export interface TieGame {
  result: Side | 'draw';
  link?: GameLink;
}

/** What the data file holds about a knockout tie; who plays it comes from the bracket. */
export interface TieRecord {
  start?: StartTime;
  games?: readonly TieGame[];
  /** Decided by the organiser: this side didn't show up, so the other goes through. */
  noShow?: Side;
  /**
   * Confirmed by the organiser once the deadline has passed without a winner: the better-placed
   * player goes through. Never assumed: the result may only be waiting to be written down.
   */
  deadlinePassed?: true;
}

export interface Tournament<P extends string = string> {
  name: string;
  timeZone: string;
  /**
   * Hours counted from a match's start time (24): the deadline of a knockout tie, and only a
   * recommendation for a league match, which may be played until the league closes.
   */
  windowHours: number;
  /**
   * When the league closes: no league match is played after it. Without one, it closes when the
   * quarter-finals start.
   */
  leagueDeadline?: StartTime;
  players: readonly Player<P>[];
  rounds: readonly Round[];
  matches: readonly Match<P>[];
  knockout: {
    stages: Record<Stage, StageSettings>;
    ties: Partial<Record<TieId, TieRecord>>;
  };
  /**
   * The organiser's order for ties the other criteria leave unresolved, set after a tiebreak
   * game: each list goes from better to worse.
   */
  tiebreaks: readonly (readonly P[])[];
}

/**
 * Typed helper for the data file: player ids are taken from `players` only, so a match or a
 * tiebreak naming an unknown id is a type error.
 */
export function defineTournament<const P extends string>(
  tournament: Omit<Tournament<NoInfer<P>>, 'players'> & { players: readonly Player<P>[] },
): Tournament<P> {
  return tournament;
}
