// Five in a row in the Mini App: the shared game shell around the board (docs/games/five-in-a-row.md).
// Its own chunk, loaded from games/screens.ts.
import type { GameLookup, GameSnapshot } from '@xesmona/games/api';
import {
  blackSeat,
  fiveInARow,
  seatOf,
  type MoveError,
  type State,
} from '@xesmona/games/five-in-a-row';
import { useState } from 'react';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { tap } from '../telegram';
import { Board, STONES } from './Board';

const MOVE_ERRORS: Partial<Record<MoveError, string>> = {
  cell_taken: 'There is a stone there already.',
};

export default function FiveInARowScreen({ snapshot: lookup }: { snapshot: GameLookup }) {
  // The lookup's gameType picked this screen, so the state is Five in a row's.
  const { snapshot, outcome, notice, channel, sending, play, clock } = useGame(
    fiveInARow,
    lookup as GameSnapshot<State>,
    MOVE_ERRORS,
  );
  const [aim, setAim] = useState<number | null>(null);
  const { state, you } = snapshot;
  const black = blackSeat(state);

  return (
    <GameShell
      snapshot={snapshot}
      outcome={outcome}
      sending={sending}
      notice={notice}
      channel={channel}
      clock={clock}
      seatColor={(seat) => STONES[seat === black ? 'black' : 'white'].fill}
    >
      <Board
        // A rematch is another board.
        key={snapshot.round}
        stones={state.stones.map((cell, i) => ({ cell, seat: seatOf(state, i) }))}
        black={black}
        player={isMyTurn(snapshot, outcome) && !sending ? you : null}
        aim={aim === null ? null : { cell: aim, legal: !state.stones.includes(aim) }}
        onAim={setAim}
        onPlay={(cell) => {
          // A taken cell has its own buzz (`rejected`).
          if (!state.stones.includes(cell)) tap();
          void play(cell);
        }}
        line={outcome !== 'draw' && outcome?.line ? outcome.line : null}
        clocks={snapshot.clock !== null}
      />
    </GameShell>
  );
}
