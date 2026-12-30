// A stand-in for the games API and Supabase Realtime, answered inside the recorder's browser: no
// server, database, bot or token. Moves go through the real engines, so every one is legal.
import type { BotLevel, GameEngine, Outcome, Seat, TurnState } from '@xesmona/games';
import {
  SERVER_TIME_HEADER,
  type ApiErrorCode,
  type ClockSnapshot,
  type GameBroadcast,
  type GameSnapshot,
  type MoveRequest,
  type SessionResponse,
} from '@xesmona/games/api';
import { runningSeatAfter, timeControlFor, timeoutRuleFor } from '@xesmona/games/clock';
import type { Page, Route, WebSocketRoute } from 'playwright';

/** How long the ready lobby and the countdown to the first clock last (ADR 0019). */
const LOBBY_MS = 2 * 60_000;
const COUNTDOWN_MS = 3_000;

export const GAME_ID = '00000000-0000-4000-8000-000000000001';
/** Never contacted: its WebSocket is answered here. */
const REALTIME_URL = 'http://realtime.invalid';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each scenario has its own types
export type AnyEngine = GameEngine<any, any, string>;

export interface Match {
  engine: AnyEngine;
  state: TurnState;
  /** Names of seats 0 and 1. Made up: the clips are public. */
  players: [string, string];
  /** The seat whose phone is recorded. */
  you: Seat;
  /** The other seat is the bot, which replies in the answer to each move (ADR 0005). */
  bot?: BotLevel;
  /** A competitive game: each seat's time left, in ms. The clocks wait for `startClock`. */
  clocks?: [number, number];
  /** With `clocks`: starts in the ready lobby, where both players tap "Ready" (ADR 0019). */
  lobby?: boolean;
}

export class Backend {
  state: TurnState;
  private version = 10;
  private clock: ClockSnapshot | null = null;
  private page: Page | undefined;
  private socket: { route: WebSocketRoute; topic: string; joinRef: string } | undefined;
  private joined: () => void = () => {};
  /** The Mini App is listening for live updates. */
  readonly live = new Promise<void>((resolve) => (this.joined = resolve));

  constructor(private readonly match: Match) {
    this.state = match.state;
    if (match.lobby && !match.clocks) throw new Error('A lobby needs clocks');
    if (!match.clocks) return;
    const timeControl = timeControlFor(match.engine.type);
    if (!timeControl) throw new Error(`${match.engine.type} has no competitive mode`);
    this.clock = {
      timeControl,
      ms: match.clocks,
      runningSeat: null,
      since: null,
      pause: null,
      lobby: match.lobby ? { ready: [], deadline: Date.now() + LOBBY_MS } : null,
      endReason: null,
    };
  }

  private get outcome(): Outcome {
    // A player who ran out of time has lost, whatever the board says.
    // Unless running out of time is a rule of the game, whose state then has the result (ADR 0026).
    if (this.flagged && this.clock && !timeoutRuleFor(this.match.engine, this.clock.timeControl)) {
      return { winner: this.clock.ms[0] === 0 ? 1 : 0 };
    }
    return this.match.engine.outcome(this.state);
  }

  /** The game ended because a player ran out of time. */
  get flagged() {
    return this.clock?.endReason === 'flag';
  }

  /** The clocks are set: the lobby, if there was one, is over. */
  get started() {
    return this.clock !== null && this.clock.since !== null;
  }

  /** The page's time: while recording, it only moves with the video's frames. */
  private async now(): Promise<number> {
    return this.page ? this.page.evaluate(() => Date.now()) : Date.now();
  }

  private timeLeft({ ms, since }: ClockSnapshot, seat: Seat, now: number) {
    return since === null ? ms[seat] : ms[seat] - (now - since);
  }

  private snapshot(): GameSnapshot<unknown> {
    const { engine, players, you, bot } = this.match;
    const outcome = this.outcome;
    return {
      id: GAME_ID,
      gameType: engine.type,
      status: outcome ? 'finished' : this.clock?.lobby ? 'lobby' : 'playing',
      mode: bot ? 'vs_bot' : 'pvp',
      botLevel: bot ?? null,
      version: this.version,
      round: 0,
      state: engine.viewFor ? engine.viewFor(this.state, you) : this.state,
      result: outcome === null ? null : outcome === 'draw' ? 'draw' : 'win',
      winnerSeat: outcome && outcome !== 'draw' ? outcome.winner : null,
      players: players.map((displayName, seat) => ({
        seat: seat as Seat,
        kind: bot && seat !== you ? 'bot' : 'human',
        displayName,
      })),
      you,
      clock: this.clock,
    };
  }

  /** Applies a move by `seat`; returns the engine's reason when it refuses it. */
  private async apply(seat: Seat, move: unknown): Promise<string | undefined> {
    const result = this.match.engine.applyMove(this.state, seat, move);
    if (!result.ok) return result.reason;
    this.state = result.state;
    this.version++;
    if (this.clock) {
      const now = await this.now();
      const ms: [number, number] = [...this.clock.ms];
      ms[seat] = this.timeLeft(this.clock, seat, now) + this.clock.timeControl.incrementMs;
      const runningSeat = runningSeatAfter(this.match.engine, this.state);
      this.clock = {
        ...this.clock,
        ms,
        runningSeat,
        since: runningSeat === null ? null : now,
        endReason: this.outcome ? 'outcome' : null,
      };
    }
    return undefined;
  }

  /** The clock of the seat to move starts running. */
  async startClock() {
    if (!this.clock) throw new Error('This match has no clocks');
    const runningSeat = runningSeatAfter(this.match.engine, this.state);
    this.clock = { ...this.clock, runningSeat, since: await this.now() };
    this.version++;
    this.broadcast();
  }

  /** A player taps "Ready". With both, the lobby ends and the first clock starts in 3 s. */
  private async ready(seat: Seat) {
    if (!this.clock?.lobby) throw new Error('This match is not in its lobby');
    const { lobby } = this.clock;
    const ready = [...new Set([...lobby.ready, seat])];
    this.clock =
      ready.length < 2
        ? { ...this.clock, lobby: { ...lobby, ready } }
        : {
            ...this.clock,
            lobby: null,
            runningSeat: runningSeatAfter(this.match.engine, this.state),
            since: (await this.now()) + COUNTDOWN_MS,
            pause: 'start',
          };
    this.version++;
  }

  /** The other player is ready: it arrives as a live update. */
  async opponentReady() {
    await this.ready(this.match.you === 0 ? 1 : 0);
    this.broadcast();
  }

  /** The page says a clock reached zero: the game ends if it really did. */
  private async flag() {
    const { clock } = this;
    if (!clock || clock.runningSeat === null || clock.endReason) return;
    if (clock.timeControl.timeoutBonusMs) throw new Error('Time-out goals are not supported');
    if (this.timeLeft(clock, clock.runningSeat, await this.now()) > 0) return;
    if (timeoutRuleFor(this.match.engine, clock.timeControl)) {
      const next = this.match.engine.timeout?.(this.state, clock.runningSeat);
      if (!next?.ok) throw new Error('The time-out was refused');
      this.state = next.state;
    }
    const ms: [number, number] = [...clock.ms];
    ms[clock.runningSeat] = 0;
    this.clock = { ...clock, ms, runningSeat: null, since: null, endReason: 'flag' };
    this.version++;
  }

  /** The other player moves: their phone isn't recorded, so it arrives as a live update. */
  async opponentMoves(move: unknown) {
    const refused = await this.apply(this.match.you === 0 ? 1 : 0, move);
    if (refused) throw new Error(`The opponent's move was refused: ${refused}`);
    this.broadcast();
  }

  /** The bot moves for as long as it has the turn. Always the same way, without aiming errors. */
  private async botReplies() {
    const { engine, you, bot } = this.match;
    const seat = you === 0 ? 1 : 0;
    while (bot && !this.outcome && this.state.turn === seat) {
      if (!engine.chooseMove) throw new Error(`${engine.type} has no bot`);
      const refused = await this.apply(
        seat,
        engine.chooseMove(this.state, seat, bot, () => 0.5),
      );
      if (refused) throw new Error(`The bot's move was refused: ${refused}`);
    }
  }

  /** The page missed some updates: the next one brings the match at `state`. */
  jumpTo(state: TurnState) {
    this.state = state;
    this.version += 2;
    this.broadcast();
  }

  /** Sends the match as it is now to the page, as a live update. */
  private broadcast() {
    if (!this.socket) throw new Error('The Mini App is not listening for live updates');
    const { engine } = this.match;
    const snapshot = this.snapshot();
    const hidden = engine.viewFor && !(engine.isPublic?.(this.state) ?? false);
    const payload: GameBroadcast<unknown> = {
      version: snapshot.version,
      state: hidden ? null : this.state,
      status: snapshot.status,
      result: snapshot.result,
      winner_seat: snapshot.winnerSeat,
      round: snapshot.round,
      mode: snapshot.mode,
      clock: snapshot.clock,
    };
    const { route, topic, joinRef } = this.socket;
    const event = { type: 'broadcast', event: 'game', payload };
    route.send(JSON.stringify([joinRef, null, topic, 'broadcast', event]));
  }

  async install(page: Page) {
    this.page = page;
    // Nothing leaves this machine: only the local Vite server is reachable.
    await page.route('**/*', (route) =>
      ['localhost', '127.0.0.1'].includes(new URL(route.request().url()).hostname)
        ? route.fallback()
        : route.abort(),
    );
    await page.route('**/api/games/**', (route) => this.answer(route));
    await page.routeWebSocket(/realtime\.invalid/, (route) => {
      route.onMessage((message) => this.onSocketMessage(route, String(message)));
    });
  }

  /** Phoenix's protocol, version 2: `[join_ref, ref, topic, event, payload]`. */
  private onSocketMessage(route: WebSocketRoute, message: string) {
    const [joinRef, ref, topic, event] = JSON.parse(message) as [string, string, string, string];
    const response = event === 'phx_join' ? { postgres_changes: [] } : {};
    route.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]));
    if (event === 'phx_join') {
      this.socket = { route, topic, joinRef };
      this.joined();
    }
  }

  private async answer(route: Route) {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/games', '');
    const serverTime = String(await this.now());
    const reply = (status: number, body: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { [SERVER_TIME_HEADER]: serverTime },
        body: JSON.stringify(body),
      });
    const refuse = (status: number, code: ApiErrorCode) => reply(status, { code });

    if (path === '/session') return reply(200, session());
    if (path.startsWith('/presence/')) return reply(200, {});
    if (path.endsWith('/moves')) {
      const { version, move } = request.postDataJSON() as MoveRequest;
      if (version !== this.version) return refuse(409, 'stale');
      const parsed = this.match.engine.parseMove(move);
      if (parsed === undefined || (await this.apply(this.match.you, parsed))) {
        return refuse(422, 'invalid_move');
      }
      await this.botReplies();
    }
    if (path.endsWith('/ready')) await this.ready(this.match.you);
    if (path.endsWith('/flag')) await this.flag();
    return reply(200, this.snapshot());
  }
}

/** An unsigned token: only its shape and expiry are read, by the page. */
function session(): SessionResponse {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return {
    supabaseUrl: REALTIME_URL,
    publishableKey: 'video',
    token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ exp: expiresAt, sub: 'video' })}.video`,
    expiresAt,
  };
}
