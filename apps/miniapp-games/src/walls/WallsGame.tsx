// A game played by Walls' rules in the Mini App (Walls, Wall Race): the shared game shell around
// the board and the wall tray. Pawns move by tapping an outlined square; walls are dragged from
// the tray (docs/games/walls.md). Each game's screen picks its variant.
import type { Seat } from '@xesmona/games';
import type { GameLookup, GameSnapshot } from '@xesmona/games/api';
import type { State, WallsVariant } from '@xesmona/games/walls';
import { useMemo } from 'react';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { tap } from '../telegram';
import { Board, PAWN_COLORS } from './Board';
import { createGeometry } from './geometry';
import { MOVE_ERRORS } from './placement';
import { useWallDrag } from './useWallDrag';
import { WallTray } from './WallTray';

/** Walls left as one small bar per wall of the board and a count, under a player's name. */
function WallsLeft({ left, total }: { left: number; total: number }) {
  return (
    <span
      className="text-tg-hint flex shrink-0 items-center gap-1 text-xs"
      aria-label={`${left} walls left`}
    >
      <span className="flex gap-px" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-2.5 w-0.5 rounded-full ${i < left ? 'bg-[#e5484d]' : 'bg-tg-hint opacity-30'}`}
          />
        ))}
      </span>
      {left}/{total}
    </span>
  );
}

interface WallsGameProps {
  /** The lookup's gameType picked the screen, so the state is the variant's. */
  lookup: GameLookup;
  variant: WallsVariant;
  /** The game's name, for the board's accessible name. */
  name: string;
  /** Whether seat 1 sees the board turned 180°, so its pawn starts at the bottom (Walls). */
  turnForSeat1: boolean;
}

export function WallsGame({ lookup, variant, name, turnForSeat1 }: WallsGameProps) {
  const { snapshot, outcome, notice, channel, sending, play, clock } = useGame(
    variant.engine,
    lookup as GameSnapshot<State>,
    MOVE_ERRORS,
  );
  const geometry = useMemo(() => createGeometry(variant.board), [variant.board]);
  const { state, you } = snapshot;
  const canPlay = isMyTurn(snapshot, outcome) && !sending && you !== null;
  const drag = useWallDrag({
    variant,
    geometry,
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
      clock={clock}
      seatColor={(seat: Seat) => PAWN_COLORS[seat].fill}
      seatBelow={(seat: Seat) => (
        <WallsLeft left={state.wallsLeft[seat]} total={variant.board.wallsPerPlayer} />
      )}
    >
      <Board
        variant={variant}
        geometry={geometry}
        name={name}
        state={state}
        outcome={outcome}
        flipped={turnForSeat1 && you === 1}
        targets={canPlay && you !== null ? variant.rules.pawnTargets(state, you) : []}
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
