// Dots and boxes in the Mini App: the shared game shell around the board, with each player's
// boxes next to their name. Its own chunk, loaded from games/screens.ts.
import { startingSeat, type Seat } from '@xesmona/games';
import type { GameLookup, GameSnapshot } from '@xesmona/games/api';
import { dotsAndBoxes, score, type MoveError, type State } from '@xesmona/games/dots-and-boxes';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { tap } from '../telegram';
import { BOX_COLORS, Board } from './Board';
import { DOTS_AND_BOXES_FEEDBACK } from './moments';

const MOVE_ERRORS: Partial<Record<MoveError, string>> = { taken: 'That line is already drawn.' };

export default function DotsAndBoxesScreen({ snapshot: lookup }: { snapshot: GameLookup }) {
  // The lookup's gameType picked this screen, so the state is Dots and boxes'.
  const { snapshot, outcome, notice, channel, sending, play, clock } = useGame(
    dotsAndBoxes,
    lookup as GameSnapshot<State>,
    MOVE_ERRORS,
    DOTS_AND_BOXES_FEEDBACK,
  );
  const starting = startingSeat(snapshot.mode ?? 'pvp', snapshot.round);
  const seatColor = (seat: Seat) => (seat === starting ? BOX_COLORS.red : BOX_COLORS.blue);
  const boxes = score(snapshot.state);

  return (
    <GameShell
      snapshot={snapshot}
      outcome={outcome}
      sending={sending}
      notice={notice}
      channel={channel}
      clock={clock}
      seatColor={seatColor}
      seatDetail={(seat: Seat) => (
        <span className="font-semibold tabular-nums" aria-label={`${boxes[seat]} boxes`}>
          {boxes[seat]}
        </span>
      )}
    >
      <Board
        state={snapshot.state}
        starting={starting}
        canPlay={isMyTurn(snapshot, outcome) && !sending}
        onPlay={(line) => {
          tap();
          void play(line);
        }}
      />
    </GameShell>
  );
}
