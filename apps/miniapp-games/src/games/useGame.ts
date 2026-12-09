// State of one game in the Mini App, for any engine: the snapshot from the lookup, live updates
// from Realtime, and optimistic moves with the shared engine. The server's answer always wins.
// A game with hidden information (`viewFor`, ADR 0016) holds the player's view, not the state:
// its moves wait for the server, and its broadcasts carry no state, so they trigger a fetch.
// Every change the player sees also gets its haptic (games/feedback.ts).
import type { GameEngine, TurnState } from '@xesmona/games';
import type { FlaggedResponse, GameSnapshot, MoveRequest } from '@xesmona/games/api';
import { closingBehavior, on } from '@tma.js/sdk-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, serverSkewMs } from '../api';
import { subscribeToGame, type ChannelStatus } from '../realtime';
import { feel, rejected } from '../telegram';
import { ApiError, GENERIC_ERROR, messageFor } from './errors';
import { feedbackFor, type GameFeedback, type Seen } from './feedback';
import { startPresence } from './presence';
import { applyBroadcast, savedOutcome } from './status';

/** A game with no haptics of its own; one object, so the feedback effect runs only on changes. */
const NO_FEEDBACK = {};

/**
 * How long after a refused move "your turn" stays quiet: the refresh that undoes the optimistic
 * move gives the turn back, which would buzz again right after the error.
 */
const QUIET_AFTER_REJECTED_MS = 1500;

/**
 * `initial` is the lookup's snapshot, so opening a game makes no extra request (ADR 0012).
 * `moveErrors` are the notices for moves the engine refuses before sending; others say nothing.
 * `View` is what the snapshot holds: the engine's state, or for a game with `viewFor` its view.
 * `game` adds the game's own haptics; pass a constant, not an object made in the render.
 */
export function useGame<
  State extends TurnState,
  Move,
  MoveError extends string,
  View extends TurnState = State,
>(
  engine: GameEngine<State, Move, MoveError>,
  initial: GameSnapshot<View>,
  moveErrors?: Partial<Record<MoveError, string>>,
  game: GameFeedback<View> = NO_FEEDBACK,
) {
  const hidden = engine.viewFor !== undefined;
  const [snapshot, setSnapshot] = useState(initial);
  const [notice, setNotice] = useState<string>();
  const [channel, setChannel] = useState<ChannelStatus>('connecting');
  const [sending, setSending] = useState(false);
  // The move being sent, for games whose moves can't be shown before the server's answer.
  const [pending, setPending] = useState<Move>();
  // A competitive game's "Ready" on its way (ADR 0019).
  const [readying, setReadying] = useState(false);
  // The version a flag was last asked at: one call per running clock at zero.
  const flaggedAt = useRef<number>(undefined);
  // The latest server version seen: older answers or broadcasts never overwrite newer state.
  const serverVersion = useRef(initial.version);
  // When the last move was refused (see QUIET_AFTER_REJECTED_MS).
  const rejectedAt = useRef(0);
  const gameId = initial.id;
  const path = `/${engine.type}/${gameId}`;

  const accept = useCallback((next: GameSnapshot<View>) => {
    if (next.version < serverVersion.current) return;
    serverVersion.current = next.version;
    setSnapshot(next);
  }, []);

  // State is only set in the promise callbacks, never synchronously.
  const refresh = useCallback(
    () =>
      api<GameSnapshot<View>>(path).then(
        (next) => {
          // A refresh is the source of truth, even at the same version (drops optimistic state).
          if (next.version < serverVersion.current) return;
          serverVersion.current = next.version;
          setSnapshot(next);
        },
        (error: unknown) => {
          // An expired session won't recover; other failures wait for the next refresh.
          if (error instanceof ApiError && error.status === 401) {
            setNotice(messageFor(error, GENERIC_ERROR));
          }
        },
      ),
    [path],
  );

  useEffect(() => {
    const unsubscribe = subscribeToGame<View>(
      gameId,
      (payload) => {
        // Checked outside the updater: React may call updaters twice, so they stay pure.
        if (payload.version <= serverVersion.current) return;
        // No state in the broadcast (hidden information): fetch this player's view.
        if (payload.state === null) {
          void refresh();
          return;
        }
        serverVersion.current = payload.version;
        setSnapshot((current) => applyBroadcast(current, payload));
      },
      (status) => {
        setChannel(status);
        // (Re)joined: fetch anything missed while the channel was down, or since the lookup.
        if (status === 'live') void refresh();
      },
    );
    // Back from the background or a network drop: the broadcasts may have been missed.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const onOnline = () => void refresh();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    // Telegram's `activated` event (`visibility_changed` in the SDK's bridge): desktop clients
    // don't always fire visibilitychange when the Mini App is selected again.
    const offActivated = on('visibility_changed', ({ is_visible }) => {
      if (is_visible) void refresh();
    });
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      offActivated();
    };
  }, [gameId, refresh]);

  // While a player has a running game on screen, the server knows they're watching and sends
  // them no turn notice in the group (ADR 0018). Spectators and finished games send nothing.
  const watching = snapshot.you !== null && snapshot.status === 'playing';
  useEffect(() => {
    if (!watching) return;
    const presence = startPresence({
      visible: () => document.visibilityState === 'visible',
      send: (method) =>
        void api(`/presence/${gameId}`, { method, keepalive: method === 'DELETE' }).catch(
          () => undefined,
        ),
    });
    const onVisibility = () => presence.visibility(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    // Desktop clients don't always fire visibilitychange (see above).
    const offVisible = on('visibility_changed', ({ is_visible }) =>
      presence.visibility(is_visible),
    );
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      offVisible();
      presence.stop();
    };
  }, [gameId, watching]);

  const play = useCallback(
    async (move: Move) => {
      if (snapshot.you === null || sending) return;
      setNotice(undefined);
      if (hidden) {
        // The view can't run the engine, and only the server knows what the move does.
        setPending(move);
      } else {
        // Without `viewFor` the snapshot holds the engine's state (View = State).
        const optimistic = engine.applyMove(snapshot.state as unknown as State, snapshot.you, move);
        if (!optimistic.ok) {
          const message = moveErrors?.[optimistic.reason];
          if (message) {
            setNotice(message);
            rejectedAt.current = Date.now();
            rejected();
          }
          return;
        }
        setSnapshot({ ...snapshot, state: optimistic.state as unknown as View });
      }
      setSending(true);
      try {
        const body: MoveRequest = { version: snapshot.version, move: engine.encodeMove(move) };
        accept(await api<GameSnapshot<View>>(`${path}/moves`, { method: 'POST', body }));
      } catch (error) {
        // The move came after the time ran out: the answer is the game ended on time (ADR 0019),
        // whose own end haptic says so.
        if (error instanceof ApiError && error.code === 'flagged') {
          accept((error.body as FlaggedResponse).game as GameSnapshot<View>);
          return;
        }
        setNotice(messageFor(error, GENERIC_ERROR));
        rejectedAt.current = Date.now();
        rejected();
        await refresh();
      } finally {
        setSending(false);
        setPending(undefined);
      }
    },
    [accept, engine, hidden, moveErrors, path, refresh, sending, snapshot],
  );

  // "Ready" in a competitive game's ready lobby (ADR 0019); the answer or the broadcast shows it.
  const ready = useCallback(async () => {
    if (snapshot.you === null || readying) return;
    setNotice(undefined);
    setReadying(true);
    try {
      accept(await api<GameSnapshot<View>>(`${path}/ready`, { method: 'POST' }));
    } catch (error) {
      setNotice(messageFor(error, GENERIC_ERROR));
      await refresh();
    } finally {
      setReadying(false);
    }
  }, [accept, path, readying, refresh, snapshot.you]);

  // The running clock reached zero on screen: ask the server, which checks with its own clock and
  // ends the game if the time is really up (ADR 0019). Once per version, so a clock that's still
  // a little ahead on the server is asked again after the next change, not every frame.
  const flag = useCallback(() => {
    if (flaggedAt.current === snapshot.version) return;
    flaggedAt.current = snapshot.version;
    api<GameSnapshot<View>>(`${path}/flag`, { method: 'POST' }).then(accept, () => undefined);
  }, [accept, path, snapshot.version]);

  // While a competitive game waits in its lobby or is played, a swipe or a tap on Close asks
  // first: the clock doesn't stop (ADR 0019).
  const live =
    snapshot.clock !== null && (snapshot.status === 'lobby' || snapshot.status === 'playing');
  useEffect(() => {
    if (!live || !closingBehavior.enableConfirmation.isAvailable()) return;
    closingBehavior.enableConfirmation();
    return () => {
      if (closingBehavior.disableConfirmation.isAvailable()) closingBehavior.disableConfirmation();
    };
  }, [live]);

  // A game lost on time has no outcome in its state: the saved result says it (ADR 0019).
  const outcome = useMemo(
    () =>
      hidden
        ? savedOutcome(snapshot)
        : (engine.outcome(snapshot.state as unknown as State) ?? savedOutcome(snapshot)),
    [engine, hidden, snapshot],
  );

  // The last snapshot the player felt, starting with the one they opened: nothing buzzes on load,
  // and a change felt once (StrictMode runs effects twice) is not felt again.
  const felt = useRef<Seen<View>>({ snapshot, outcome });
  useEffect(() => {
    const next = { snapshot, outcome };
    const feedback = feedbackFor(felt.current, next, game);
    felt.current = next;
    if (!feedback) return;
    const justRejected = Date.now() - rejectedAt.current < QUIET_AFTER_REJECTED_MS;
    if (feedback.kind === 'yourTurn' && justRejected) return;
    feel(feedback);
  }, [game, outcome, snapshot]);

  const clock = useMemo(
    () => ({ skewMs: serverSkewMs, ready, readying, flag }),
    [flag, ready, readying],
  );

  return { snapshot, outcome, notice, channel, sending, pending, play, clock };
}
