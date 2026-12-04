// Walls in the Mini App: the shared game shell around the board and the wall tray. Its own
// chunk, loaded from games/screens.ts. Pawns move by tapping an outlined square; walls are
// dragged from the tray (docs/games/walls.md).
import type { Seat } from '@xesmona/games';
import type { GameLookup, GameSnapshot } from '@xesmona/games/api';
import { WALLS_PER_PLAYER, pawnTargets, walls, type State } from '@xesmona/games/walls';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { tap } from '../telegram';
import { Board, PAWN_COLORS } from './Board';
import { MOVE_ERRORS } from './placement';
import { useWallDrag } from './useWallDrag';
import { WallTray } from './WallTray';

/** Walls left as ten small bars and a count, next to a player's name. */
function WallsLeft({ left }: { left: number }) {
  return (
    <span
      className="text-tg-hint flex shrink-0 items-center gap-1 text-xs"
      aria-label={`${left} walls left`}
    >
      <span className="flex gap-px" aria-hidden>
        {Array.from({ length: WALLS_PER_PLAYER }, (_, i) => (
          <span
            key={i}
            className={`h-2.5 w-0.5 rounded-full ${i < left ? 'bg-tg-button' : 'bg-tg-hint opacity-30'}`}
          />
        ))}
      </span>
      {left}/{WALLS_PER_PLAYER}
    </span>
  );
}

export default function WallsScreen({ snapshot: lookup }: { snapshot: GameLookup }) {
  // The lookup's gameType picked this screen, so the state is Walls'.
  const { snapshot, outcome, notice, channel, sending, play } = useGame(
    walls,
    lookup as GameSnapshot<State>,
    MOVE_ERRORS,
  );
  const { state, you } = snapshot;
  const canPlay = isMyTurn(snapshot, outcome) && !sending && you !== null;
  const drag = useWallDrag({
    state,
    seat: you,
    enabled: canPlay && you !== null && state.wallsLeft[you] > 0,
    onPlace: (move) => void play(move),
  });

  return (
    <GameShell
      snapshot={snapshot}
      outcome={outcome}
      sending={sending}
      notice={drag.notice ?? notice}
      channel={channel}
      seatColor={(seat: Seat) => PAWN_COLORS[seat].fill}
      seatDetail={(seat: Seat) => <WallsLeft left={state.wallsLeft[seat]} />}
    >
      <Board
        state={state}
        outcome={outcome}
        flipped={you === 1}
        targets={canPlay && you !== null ? pawnTargets(state, you) : []}
        onMove={(to) => {
          tap();
          drag.clearNotice();
          void play({ kind: 'pawn', to });
        }}
        ghost={drag.ghost}
        aim={drag.aim}
        groupRef={drag.boardRef}
      />
      {you !== null && snapshot.status === 'playing' && (
        <WallTray
          enabled={canPlay && state.wallsLeft[you] > 0}
          dragging={drag.dragging}
          handlers={drag.handlers}
        />
      )}
    </GameShell>
  );
}
