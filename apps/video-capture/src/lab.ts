// The games' Labs, open to phones on the same Wi-Fi, and a Cap Golf match on the real match screen,
// between two of them or against the bot (docs/games/cap-golf.md). The match is kept in memory: no
// database or Telegram, and anyone on the network can play. For development only.
import {
  BOT_LEVELS,
  BOT_LEVEL_NAMES,
  other,
  startingSeat,
  type BotLevel,
  type Seat,
} from '@xesmona/games';
import {
  SERVER_TIME_HEADER,
  type GameBroadcast,
  type GameSnapshot,
  type MoveRequest,
  type SessionResponse,
} from '@xesmona/games/api';
import {
  HOLES,
  ballOf,
  capGolf,
  holeOf,
  initialState,
  isHoled,
  type State,
} from '@xesmona/games/cap-golf';
import { createServer, type IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { startVite } from './servers';
import { acceptSocket } from './socket';

const PORT = Number(process.env.PORT) || 5195;
/** Only this machine reaches it: the phones go through Vite. */
const MATCH_PORT = PORT + 1;
const MATCH_URL = `http://127.0.0.1:${MATCH_PORT}`;
const GAME_ID = '00000000-0000-4000-8000-000000000002';
const NAMES = ['Blue', 'Orange'] as const;
const SEATS = [0, 1] as const;
/** The bot's seat when one person plays against it. */
const BOT = 1;

let round = 0;
/** The bot's level, or null in a match for two. */
let level: BotLevel | null = null;
let state: State = capGolf.initialState(startingSeat(round));
// Higher than any before a restart, so that a page left open still takes the updates.
let version = Math.floor(Date.now() / 1000);
/** When the first shot of the match arrived. */
let startedAt = 0;
/** Shots of this match that moved the other player's ball. */
let hits = 0;
const results: string[] = [];
const listeners = new Map<object, (payload: GameBroadcast<State>) => void>();

function snapshot(you: Seat | null): GameSnapshot<State> {
  const outcome = capGolf.outcome(state);
  return {
    id: GAME_ID,
    gameType: capGolf.type,
    status: outcome ? 'finished' : 'playing',
    mode: level ? 'vs_bot' : 'pvp',
    botLevel: level,
    version,
    round,
    state,
    result: outcome === null ? null : outcome === 'draw' ? 'draw' : 'win',
    winnerSeat: outcome && outcome !== 'draw' ? outcome.winner : null,
    players: SEATS.map((seat) => ({
      seat,
      kind: level && seat === BOT ? 'bot' : 'human',
      displayName: level && seat === BOT ? 'Bot' : NAMES[seat],
    })),
    you,
    clock: null,
  };
}

function broadcast() {
  const { status, result, winnerSeat, mode, clock } = snapshot(null);
  const payload = {
    version,
    state,
    status,
    result,
    winner_seat: winnerSeat,
    round,
    mode,
    clock,
  };
  for (const send of listeners.values()) send(payload);
}

function play(seat: Seat, value: unknown) {
  const move = capGolf.parseMove(value);
  const result = move && capGolf.applyMove(state, seat, move);
  if (!result?.ok) return false;
  const rival = ballOf(other(seat));
  const from = state.pieces[rival],
    to = result.state.pieces[rival];
  if (state.shots === 0) startedAt = Date.now();
  if (from && (from.x !== to?.x || from.y !== to.y)) hits++;
  state = result.state;
  version++;
  const outcome = capGolf.outcome(state);
  if (outcome) {
    const winner = outcome === 'draw' ? 'Draw' : `${NAMES[outcome.winner]} wins`;
    const minutes = ((Date.now() - startedAt) / 60_000).toFixed(1);
    const holed = isHoled(state, 0) || isHoled(state, 1);
    results.push(
      `${holeOf(state).name}${level ? `, bot ${BOT_LEVEL_NAMES[level]}` : ''}: ${winner}${holed ? '' : ' by distance'} · ${NAMES[state.starting]} started · ${state.shots} shots, ${hits} moved the other ball · ${minutes} min`,
    );
    console.log(`Match ${results.length}: ${results.at(-1)}`);
  }
  return true;
}

/** The bot's reply, in the same save as the person's shot. */
function botPlays() {
  if (!level || state.turn !== BOT || capGolf.outcome(state)) return;
  if (!play(BOT, capGolf.chooseMove(state, BOT, level))) throw new Error('Illegal bot shot');
}

function newMatch(hole: number, against: BotLevel | null) {
  level = against;
  round++;
  version++;
  hits = 0;
  state = initialState(startingSeat(round), hole);
  botPlays();
  broadcast();
}

/** The Mini App as a player: its development mock of Telegram reads who opened which game. */
function pageOf(seat: Seat) {
  const initData = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: seat + 1, first_name: NAMES[seat], language_code: 'en' }),
    start_param: GAME_ID.replaceAll('-', ''),
    signature: 'lab',
    hash: 'lab',
  });
  return `/apps/games/?${new URLSearchParams({ devInitData: String(initData) })}`;
}
function seatOf(request: IncomingMessage): Seat | null {
  const raw = request.headers.authorization?.replace(/^tma /, '') ?? '';
  const { id } = JSON.parse(new URLSearchParams(raw).get('user') ?? '{}') as { id?: number };
  return id === 1 ? 0 : id === 2 ? 1 : null;
}

/** An unsigned token: the page only reads its shape and expiry. */
function session(): SessionResponse {
  const expiresAt = Math.floor(Date.now() / 1000) + 24 * 3600;
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return {
    supabaseUrl: MATCH_URL,
    publishableKey: 'lab',
    token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ exp: expiresAt, sub: 'lab' })}.lab`,
    expiresAt,
  };
}

const home = () => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Cap Golf Lab</title>
<style>
  body { max-width: 26rem; margin: auto; padding: 1.5rem; font: 1rem system-ui; background: #17212b; color: #f5f5f5 }
  select { width: 100%; margin: .75rem 0; padding: .75rem; border-radius: 1rem; font: 1rem system-ui }
  a, button { display: block; box-sizing: border-box; width: 100%; margin: .75rem 0; padding: 1rem; border: 0; border-radius: 1rem;
    font: 600 1.1rem system-ui; text-align: center; text-decoration: none; color: #fff }
  button { background: #3a4a5c } p, li { color: #a9bccd; line-height: 1.5 }
</style>
<h1>Cap Golf Lab</h1>
<p>Choose who plays Orange and a hole to start a match. Then choose a colour: one phone each, or Blue against the bot.</p>
<form method="post" action="/api/new"><select name="level" aria-label="Who plays Orange"><option value="">Orange: a person</option>${BOT_LEVELS.map((l) => `<option value="${l}"${l === level ? ' selected' : ''}>Orange: bot, ${BOT_LEVEL_NAMES[l]}</option>`).join('')}</select>${HOLES.map(({ name }, i) => `<button name="hole" value="${i}">${name}</button>`).join('')}</form>
<a href="/api/play/0" style="background:#1769c2">Play as Blue</a>
${level ? '' : '<a href="/api/play/1" style="background:#b8500f">Play as Orange</a>'}
<p>${state.shots === 0 ? `A match on “${holeOf(state).name}” is ready to start.` : capGolf.outcome(state) ? 'The last match has ended.' : `A match on “${holeOf(state).name}” is in progress. Starting another ends it.`}</p>
<h2>Matches: ${results.length}</h2><ol>${results.map((r) => `<li>${r}</li>`).join('')}</ol>`;

async function bodyOf(request: IncomingMessage) {
  let text = '';
  for await (const chunk of request) text += chunk;
  return text;
}

const server = createServer((request, response) => {
  void (async () => {
    const reply = (status: number, body: unknown) =>
      response
        .writeHead(status, {
          'content-type': 'application/json',
          [SERVER_TIME_HEADER]: String(Date.now()),
        })
        .end(JSON.stringify(body));
    const go = (location: string) =>
      response.writeHead(303, { location, 'cache-control': 'no-store' }).end();
    const path = new URL(request.url ?? '/', MATCH_URL).pathname;
    if (path === '/api/new' && request.method === 'POST') {
      const form = new URLSearchParams(await bodyOf(request));
      const hole = Number(form.get('hole'));
      if (!HOLES[hole]) return reply(422, { code: 'invalid_hole' });
      newMatch(hole, BOT_LEVELS.find((l) => l === form.get('level')) ?? null);
      return go('/api/');
    }
    if (path === '/api/play/0') return go(pageOf(0));
    if (path === '/api/play/1') return go(pageOf(1));
    if (path === '/api/')
      return response
        .writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' })
        .end(home());
    if (!path.startsWith('/api/games/')) return reply(404, { code: 'not_found' });

    const seat = seatOf(request);
    if (path.endsWith('/session')) return reply(200, session());
    if (path.includes('/presence/')) return reply(200, {});
    if (path.endsWith('/moves')) {
      const { version: seen, move } = JSON.parse(await bodyOf(request)) as MoveRequest;
      if (seen !== version) return reply(409, { code: 'stale' });
      if (seat === null || !play(seat, move)) return reply(422, { code: 'invalid_move' });
      botPlays();
      broadcast();
    }
    return reply(200, snapshot(seat));
  })().catch((error: unknown) => {
    console.error(error);
    if (!response.headersSent) response.writeHead(400);
    response.end();
  });
});

// Supabase Realtime, as far as the Mini App uses it. Phoenix's protocol, version 2:
// `[join_ref, ref, topic, event, payload]`.
server.on('upgrade', (request, socket) => {
  const id = {};
  const send = acceptSocket(request, socket, {
    onClose: () => listeners.delete(id),
    onText: (text) => {
      const [joinRef, ref, topic, event] = JSON.parse(text) as [string, string, string, string];
      const response = event === 'phx_join' ? { postgres_changes: [] } : {};
      send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]));
      if (event === 'phx_join')
        listeners.set(id, (payload) =>
          send(
            JSON.stringify([
              joinRef,
              null,
              topic,
              'broadcast',
              { type: 'broadcast', event: 'game', payload },
            ]),
          ),
        );
      if (event === 'phx_leave') listeners.delete(id);
    },
  });
});

server.listen(MATCH_PORT, '127.0.0.1');
const vite = await startVite(fileURLToPath(new URL('../../miniapp-games', import.meta.url)), PORT, {
  args: ['--host'],
  base: '/apps/games/',
  env: { SERVER_URL: MATCH_URL, SUPABASE_URL: MATCH_URL },
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
  process.on(signal, () => {
    vite.stop();
    process.exit(0);
  });

const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((a) => a?.family === 'IPv4' && !a.internal);
console.log(`Cap Golf Lab: http://localhost:${PORT}/api/`);
for (const a of addresses) console.log(`On a phone:   http://${a!.address}:${PORT}/api/`);
