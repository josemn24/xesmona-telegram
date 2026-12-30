// Chess in the Mini App: the shared game shell around the board, with what each player has taken
// under their name (docs/games/chess.md). Its own chunk, loaded from games/screens.ts.
import type { GameLookup, GameSnapshot } from '@xesmona/games/api';
import {
  ENDING_NAMES,
  checkedKing,
  chess,
  colorOf,
  ending,
  legalMoves,
  type State,
} from '@xesmona/games/chess';
import { useMemo } from 'react';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { tap } from '../telegram';
import { Board } from './Board';
import { Captured } from './Captured';
import { CHESS_FEEDBACK } from './moments';
import { piecesOf, plyOf } from './squares';

const SIDE_COLORS = { w: '#fdfcf8', b: '#0e1013' } as const;

export default function ChessScreen({ snapshot: lookup }: { snapshot: GameLookup }) {
  // The lookup's gameType picked this screen, so the state is chess'.
  const { snapshot, outcome, notice, channel, sending, play } = useGame(
    chess,
    lookup as GameSnapshot<State>,
    undefined,
    CHESS_FEEDBACK,
  );
  const { state, you, round } = snapshot;
  const mine = isMyTurn(snapshot, outcome) && !sending;
  // Listing the moves is the slow part, and only the player to move needs them.
  const moves = useMemo(() => (mine ? legalMoves(state) : []), [mine, state]);
  const { pieces, check, end } = useMemo(
    () => ({ pieces: piecesOf(state.fen), check: checkedKing(state), end: ending(state) }),
    [state],
  );
  const color = you === null ? null : colorOf(state, you);
  const detail = end
    ? ENDING_NAMES[end.reason]
    : check && snapshot.status === 'playing' && 'Check!';

  return (
    <GameShell
      snapshot={snapshot}
      outcome={outcome}
      sending={sending}
      notice={notice}
      channel={channel}
      seatColor={(seat) => SIDE_COLORS[colorOf(state, seat)]}
      seatBelow={(seat) => <Captured by={colorOf(state, seat)} pieces={pieces} />}
      footer={(line) => (
        <div className="text-center" aria-live="polite">
          <p className="text-lg font-semibold">{line}</p>
          {detail && <p className="text-tg-hint text-sm">{detail}</p>}
        </div>
      )}
    >
      <Board
        // A rematch is another board: nothing slides from the last one.
        key={round}
        pieces={pieces}
        moves={moves}
        player={mine ? color : null}
        // Spectators see it from White's side.
        turned={color === 'b'}
        last={state.last}
        // From the position and not the version, which the server's answer to a move changes: the
        // piece would slide twice.
        ply={plyOf(state.fen)}
        check={check}
        onTap={tap}
        onMove={(move) => void play(move)}
      />
    </GameShell>
  );
}
