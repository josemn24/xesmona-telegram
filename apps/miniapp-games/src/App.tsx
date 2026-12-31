import { initData, on, useSignal } from '@tma.js/sdk-react';
import { gameIdFromHex, isGameIdHex, type GameLookup } from '@xesmona/games/api';
import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from './api';
import { GENERIC_ERROR, messageFor } from './games/errors';
import { screenLoader, type GameScreen } from './games/screens';

const Lab = import.meta.env.DEV ? lazy(() => import('./caps/Lab')) : null;
const SumoLab = import.meta.env.DEV ? lazy(() => import('./cap-sumo/Lab')) : null;
const GolfLab = import.meta.env.DEV ? lazy(() => import('./cap-golf/Lab')) : null;
const ChessLab = import.meta.env.DEV ? lazy(() => import('./chess/Lab')) : null;
const FiveLab = import.meta.env.DEV ? lazy(() => import('./five-in-a-row/Lab')) : null;

export function App() {
  const startParam = useSignal(initData.startParam);
  if (Lab && (startParam === 'caps_lab' || new URLSearchParams(location.search).has('capsLab'))) {
    return (
      <Suspense fallback={null}>
        <Lab />
      </Suspense>
    );
  }
  if (SumoLab && new URLSearchParams(location.search).has('sumoLab')) {
    return (
      <Suspense fallback={null}>
        <SumoLab />
      </Suspense>
    );
  }
  if (GolfLab && new URLSearchParams(location.search).has('golfLab')) {
    return (
      <Suspense fallback={null}>
        <GolfLab />
      </Suspense>
    );
  }
  if (ChessLab && new URLSearchParams(location.search).has('chessLab')) {
    return (
      <Suspense fallback={null}>
        <ChessLab />
      </Suspense>
    );
  }
  if (FiveLab && new URLSearchParams(location.search).has('fiveLab')) {
    return (
      <Suspense fallback={null}>
        <FiveLab />
      </Suspense>
    );
  }

  // `startapp` carries the game id as 32 hex chars (ADR 0007).
  if (startParam && isGameIdHex(startParam)) {
    const gameId = gameIdFromHex(startParam);
    return <GameLoader key={gameId} gameId={gameId} />;
  }

  // Opened without a game (e.g. from the bot's private chat: no start_param, ADR 0007).
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-4 text-center">
      <h1 className="text-2xl font-bold">Xesmona Games</h1>
      <p className="text-tg-hint">
        Start a game from a chat: send <strong>/four</strong> in a group, or type the bot&apos;s
        name in any chat. Then tap <strong>Open game</strong>.
      </p>
      <p className="text-tg-hint">
        Games started with their command in a group get turn reminders: the bot tells each player
        when it&apos;s their turn.
      </p>
    </main>
  );
}

type Loaded = { snapshot: GameLookup; Screen: GameScreen } | { error: string };

/** Asks the server which game the id is, then loads that game's screen (ADR 0012). */
async function loadGame(gameId: string): Promise<Loaded> {
  const snapshot = await api<GameLookup>(`/lookup/${gameId}`);
  const load = screenLoader(snapshot.gameType);
  // A game newer than this build of the Mini App (e.g. a cached bundle).
  if (!load) return { error: "This game can't be opened here." };
  const { default: Screen } = await load();
  return { snapshot, Screen };
}

function GameLoader({ gameId }: { gameId: string }) {
  const [loaded, setLoaded] = useState<Loaded>();

  // State is only set in the promise callbacks, never synchronously.
  useEffect(() => {
    let active = true;
    let loading = false;
    let done = false;
    const load = () => {
      if (loading || done) return;
      loading = true;
      loadGame(gameId)
        .then(
          (result) => {
            done = true;
            if (active) setLoaded(result);
          },
          // Offline, expired session, missing game, or a screen chunk that didn't load.
          (error: unknown) => {
            if (active) setLoaded({ error: messageFor(error, GENERIC_ERROR) });
          },
        )
        .finally(() => {
          loading = false;
        });
    };
    load();
    // A failed load is tried again when the player comes back or the network does.
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', load);
    const offActivated = on('visibility_changed', ({ is_visible }) => {
      if (is_visible) load();
    });
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', load);
      offActivated();
    };
  }, [gameId]);

  if (loaded && 'Screen' in loaded) {
    const { Screen, snapshot } = loaded;
    return <Screen snapshot={snapshot} />;
  }
  return (
    <main className="flex min-h-dvh items-center justify-center p-4 text-center">
      <p className="text-tg-hint">{loaded?.error ?? 'Loading the game…'}</p>
    </main>
  );
}
