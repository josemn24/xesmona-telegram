// A stand-in for the games API and Supabase Realtime, answered inside the recorder's browser: no
// server, database, bot or token. Moves go through the real engines, so every one is legal.
import type { GameEngine, Outcome, Seat, TurnState } from '@xesmona/games';
import {
  SERVER_TIME_HEADER,
  type ApiErrorCode,
  type GameBroadcast,
  type GameSnapshot,
  type MoveRequest,
  type SessionResponse,
} from '@xesmona/games/api';
import type { Page, Route, WebSocketRoute } from 'playwright';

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
}

export class Backend {
  state: TurnState;
  private version = 10;
  private socket: { route: WebSocketRoute; topic: string; joinRef: string } | undefined;
  private joined: () => void = () => {};
  /** The Mini App is listening for live updates. */
  readonly live = new Promise<void>((resolve) => (this.joined = resolve));

  constructor(private readonly match: Match) {
    this.state = match.state;
  }

  private get outcome(): Outcome {
    return this.match.engine.outcome(this.state);
  }

  private snapshot(): GameSnapshot<unknown> {
    const { engine, players, you } = this.match;
    const outcome = this.outcome;
    return {
      id: GAME_ID,
      gameType: engine.type,
      status: outcome ? 'finished' : 'playing',
      mode: 'pvp',
      botLevel: null,
      version: this.version,
      round: 0,
      state: engine.viewFor ? engine.viewFor(this.state, you) : this.state,
      result: outcome === null ? null : outcome === 'draw' ? 'draw' : 'win',
      winnerSeat: outcome && outcome !== 'draw' ? outcome.winner : null,
      players: players.map((displayName, seat) => ({
        seat: seat as Seat,
        kind: 'human',
        displayName,
      })),
      you,
      clock: null,
    };
  }

  /** Applies a move by `seat`; returns the engine's reason when it refuses it. */
  private apply(seat: Seat, move: unknown): string | undefined {
    const result = this.match.engine.applyMove(this.state, seat, move);
    if (!result.ok) return result.reason;
    this.state = result.state;
    this.version++;
    return undefined;
  }

  /** The other player moves: their phone isn't recorded, so it arrives as a live update. */
  opponentMoves(move: unknown) {
    const refused = this.apply(this.match.you === 0 ? 1 : 0, move);
    if (refused) throw new Error(`The opponent's move was refused: ${refused}`);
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
      clock: null,
    };
    const { route, topic, joinRef } = this.socket;
    const event = { type: 'broadcast', event: 'game', payload };
    route.send(JSON.stringify([joinRef, null, topic, 'broadcast', event]));
  }

  async install(page: Page) {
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
    const reply = (status: number, body: unknown) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { [SERVER_TIME_HEADER]: String(Date.now()) },
        body: JSON.stringify(body),
      });
    const refuse = (status: number, code: ApiErrorCode) => reply(status, { code });

    if (path === '/session') return reply(200, session());
    if (path.startsWith('/presence/')) return reply(200, {});
    if (path.endsWith('/moves')) {
      const { version, move } = request.postDataJSON() as MoveRequest;
      if (version !== this.version) return refuse(409, 'stale');
      const parsed = this.match.engine.parseMove(move);
      if (parsed === undefined || this.apply(this.match.you, parsed)) {
        return refuse(422, 'invalid_move');
      }
    }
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
