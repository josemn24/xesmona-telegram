// State of one game in the Mini App, for any engine: the snapshot from the lookup, live updates
// from Realtime, and optimistic moves with the shared engine. The server's answer always wins.
import type { GameEngine, TurnState } from '@xesmona/games';
import type { GameSnapshot, MoveRequest } from '@xesmona/games/api';
import { on } from '@tma.js/sdk-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { subscribeToGame, type ChannelStatus } from '../realtime';
import { ApiError, GENERIC_ERROR, messageFor } from './errors';
import { applyBroadcast } from './status';

/**
 * `initial` is the lookup's snapshot, so opening a game makes no extra request (ADR 0012).
 * `moveErrors` are the notices for moves the engine refuses before sending; others say nothing.
 */
export function useGame<State extends TurnState, Move, MoveError extends string>(
  engine: GameEngine<State, Move, MoveError>,
  initial: GameSnapshot<State>,
  moveErrors?: Partial<Record<MoveError, string>>,
) {
  const [snapshot, setSnapshot] = useState(initial);
  const [notice, setNotice] = useState<string>();
  const [channel, setChannel] = useState<ChannelStatus>('connecting');
  const [sending, setSending] = useState(false);
  // The latest server version seen: older answers or broadcasts never overwrite newer state.
  const serverVersion = useRef(initial.version);
  const gameId = initial.id;
  const path = `/${engine.type}/${gameId}`;

  const accept = useCallback((next: GameSnapshot<State>) => {
    if (next.version < serverVersion.current) return;
    serverVersion.current = next.version;
    setSnapshot(next);
  }, []);

  // State is only set in the promise callbacks, never synchronously.
  const refresh = useCallback(
    () =>
      api<GameSnapshot<State>>(path).then(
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
    const unsubscribe = subscribeToGame<State>(
      gameId,
      (payload) => {
        // Checked outside the updater: React may call updaters twice, so they stay pure.
        if (payload.version <= serverVersion.current) return;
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

  const play = useCallback(
    async (move: Move) => {
      if (snapshot.you === null || sending) return;
      const optimistic = engine.applyMove(snapshot.state, snapshot.you, move);
      if (!optimistic.ok) {
        const message = moveErrors?.[optimistic.reason];
        if (message) setNotice(message);
        return;
      }
      setNotice(undefined);
      setSending(true);
      setSnapshot({ ...snapshot, state: optimistic.state });
      try {
        const body: MoveRequest = { version: snapshot.version, move: engine.encodeMove(move) };
        accept(await api<GameSnapshot<State>>(`${path}/moves`, { method: 'POST', body }));
      } catch (error) {
        setNotice(messageFor(error, GENERIC_ERROR));
        await refresh();
      } finally {
        setSending(false);
      }
    },
    [accept, engine, moveErrors, path, refresh, sending, snapshot],
  );

  return { snapshot, outcome: engine.outcome(snapshot.state), notice, channel, sending, play };
}
