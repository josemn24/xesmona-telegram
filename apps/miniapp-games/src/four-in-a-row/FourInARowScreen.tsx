// Four in a row in the Mini App: the shared game shell around the board. Its own chunk, loaded
// from games/screens.ts.
import { startingSeat, type Seat } from '@xesmona/games';
import type { GameLookup, GameSnapshot } from '@xesmona/games/api';
import { fourInARow, type MoveError, type State } from '@xesmona/games/four-in-a-row';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { tap } from '../telegram';
import { Board, DISC_COLORS } from './Board';

const MOVE_ERRORS: Partial<Record<MoveError, string>> = { column_full: 'That column is full.' };

export default function FourInARowScreen({ snapshot: lookup }: { snapshot: GameLookup }) {
  // The lookup's gameType picked this screen, so the state is Four in a row's.
  const { snapshot, outcome, notice, channel, sending, play, clock } = useGame(
    fourInARow,
    lookup as GameSnapshot<State>,
    MOVE_ERRORS,
  );
  const starting = startingSeat(snapshot.mode ?? 'pvp', snapshot.round);
  const seatColor = (seat: Seat) => (seat === starting ? DISC_COLORS.red : DISC_COLORS.yellow);

  return (
    <GameShell
      snapshot={snapshot}
      outcome={outcome}
      sending={sending}
      notice={notice}
      channel={channel}
      clock={clock}
      seatColor={seatColor}
    >
      <Board
        state={snapshot.state}
        starting={starting}
        outcome={outcome}
        round={snapshot.round}
        canPlay={isMyTurn(snapshot, outcome) && !sending}
        onPlay={(column) => {
          tap();
          void play(column);
        }}
      />
    </GameShell>
  );
}
