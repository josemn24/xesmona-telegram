// Sink the Fleet in the Mini App: the shared game shell around the setup screen, then the two
// grids. The snapshot holds this player's view, never the state (ADR 0016), so shots wait for
// the server's answer. Its own chunk, loaded from games/screens.ts.
import { other, startingSeat, type Seat } from '@xesmona/games';
import type { GameLookup, GameSnapshot } from '@xesmona/games/api';
import { fleet, type FleetView, type MoveError } from '@xesmona/games/fleet';
import { useEffect, useState } from 'react';
import { GameShell } from '../games/GameShell';
import { isMyTurn, playerName } from '../games/status';
import { useGame } from '../games/useGame';
import { tap } from '../telegram';
import { cellStates, lastShotAt, newShots, shipsLeft } from './cells';
import { FLEET_COLORS, Grid } from './Grid';
import { FLEET_FEEDBACK } from './moments';
import { SetupBoard } from './SetupBoard';

const MOVE_ERRORS: Partial<Record<MoveError, string>> = {};

/** Below this height the two grids don't fit together: a toggle shows one at a time. */
const SHORT_SCREEN = '(max-height: 640px)';

function useShortScreen() {
  const [short, setShort] = useState(() => window.matchMedia(SHORT_SCREEN).matches);
  useEffect(() => {
    const query = window.matchMedia(SHORT_SCREEN);
    const onChange = () => setShort(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return short;
}

function ShipsLeft({ view, owner, name }: { view: FleetView; owner: Seat; name: string }) {
  return (
    <p className="text-tg-hint flex flex-wrap items-center justify-center gap-x-2 text-xs">
      <span>{name}:</span>
      {shipsLeft(view, owner).map(({ length, sunk }, i) => (
        <span
          key={i}
          className={sunk ? 'line-through opacity-50' : undefined}
          aria-label={`${length}-cell ship${sunk ? ', sunk' : ''}`}
        >
          {'■'.repeat(length)}
        </span>
      ))}
    </p>
  );
}

export default function FleetScreen({ snapshot: lookup }: { snapshot: GameLookup }) {
  // The lookup's gameType picked this screen, so the state is Sink the Fleet's view.
  const { snapshot, outcome, notice, channel, sending, pending, play } = useGame(
    fleet,
    lookup as GameSnapshot<FleetView>,
    MOVE_ERRORS,
    FLEET_FEEDBACK,
  );
  const short = useShortScreen();
  const [showOwn, setShowOwn] = useState(false);
  const view = snapshot.state;
  const me = snapshot.you;
  // The shots each grid got with the last update (a bot's run), derived from the previous view
  // during render (React's pattern for state from props).
  const [seen, setSeen] = useState(view);
  const [fresh, setFresh] = useState<[number[], number[]]>([[], []]);
  if (seen !== view) {
    const next: [number[], number[]] = [newShots(seen, view, 0), newShots(seen, view, 1)];
    const count = (v: FleetView) => v.shots[0].length + v.shots[1].length;
    // A refresh with the same shots (the broadcast after our own move) keeps the highlight.
    if (count(view) !== count(seen)) setFresh(next);
    setSeen(view);
  }
  const starting = startingSeat(snapshot.mode ?? 'pvp', snapshot.round);
  const seatColor = (seat: Seat) => (seat === starting ? FLEET_COLORS.hit : FLEET_COLORS.ship);
  const playing = snapshot.status === 'playing';
  const bothReady = view.ready[0] && view.ready[1];

  const afloat = (seat: Seat) => shipsLeft(view, seat).filter((ship) => !ship.sunk).length;
  const shell = {
    snapshot,
    outcome,
    sending,
    notice,
    channel,
    seatColor,
    seatDetail: (seat: Seat) => (
      <span className="tabular-nums" aria-label={`${afloat(seat)} ships afloat`}>
        🚢{afloat(seat)}
      </span>
    ),
  };

  // Setup: place my fleet, then wait for the other player's.
  if (playing && !bothReady) {
    if (me !== null && !view.ready[me]) {
      return (
        <GameShell {...shell} status={sending ? 'Sending your fleet…' : 'Place your fleet'}>
          <SetupBoard sending={sending} onReady={(ships) => void play({ fleet: ships })} />
        </GameShell>
      );
    }
    const waitingFor = view.ready[0] ? 1 : 0;
    return (
      <GameShell
        {...shell}
        status={
          me === null
            ? 'The players are placing their fleets · watching'
            : `Waiting for ${playerName(snapshot, waitingFor)} to place their fleet…`
        }
      >
        {me !== null && (
          <Grid label="Your fleet" cells={cellStates(view, me)} ships={view.fleets[me]} />
        )}
      </GameShell>
    );
  }

  // Firing, and the final board: the opponent's grid on top, where you shoot.
  const target: Seat = me === null ? other(starting) : other(me);
  const own: Seat = other(target);
  const canShoot = isMyTurn(snapshot, outcome) && !sending;
  const pendingShot = pending && 'shot' in pending ? pending.shot : undefined;
  const targetName = me === null ? playerName(snapshot, target) : 'Their fleet';
  const ownName = me === null ? playerName(snapshot, own) : 'Your fleet';

  const targetGrid = (
    <Grid
      label={targetName}
      cells={cellStates(view, target)}
      ships={view.fleets[target]}
      last={lastShotAt(view, target)}
      fresh={fresh[target]}
      pending={pendingShot}
      onCell={
        canShoot
          ? (cell) => {
              tap();
              void play({ shot: cell });
            }
          : undefined
      }
      className={short ? 'max-w-[calc(100dvh-14rem)]' : 'max-w-[calc(100dvh-24rem)]'}
    />
  );
  const ownGrid = (
    <Grid
      label={ownName}
      cells={cellStates(view, own)}
      ships={view.fleets[own]}
      last={lastShotAt(view, own)}
      fresh={fresh[own]}
      className={short ? 'max-w-[calc(100dvh-14rem)]' : 'max-w-[45%]'}
    />
  );

  return (
    <GameShell {...shell}>
      {short ? (
        <>
          <div className="flex justify-center gap-2 text-sm" role="tablist">
            {[false, true].map((own) => (
              <button
                key={String(own)}
                type="button"
                role="tab"
                aria-selected={showOwn === own}
                className={`rounded-full px-3 py-1 ${showOwn === own ? 'bg-tg-surface-strong font-semibold' : 'bg-tg-surface'}`}
                onClick={() => setShowOwn(own)}
              >
                {own ? ownName : targetName}
              </button>
            ))}
          </div>
          {showOwn ? ownGrid : targetGrid}
        </>
      ) : (
        <>
          <p className="text-tg-hint -mb-2 text-center text-xs">{targetName}</p>
          {targetGrid}
          <p className="text-tg-hint -mb-2 text-center text-xs">{ownName}</p>
          {ownGrid}
        </>
      )}
      <div className="flex flex-col gap-1">
        <ShipsLeft view={view} owner={target} name={targetName} />
        <ShipsLeft view={view} owner={own} name={ownName} />
      </div>
    </GameShell>
  );
}
