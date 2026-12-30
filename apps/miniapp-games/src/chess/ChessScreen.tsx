// Chess in the Mini App: the shared game shell around the board, with what each player has taken
// under their name (docs/games/chess.md). Its own chunk, loaded from games/screens.ts.
import type { GameLookup, GameSnapshot } from '@xesmona/games/api';
import {
  checkedKing,
  chess,
  colorOf,
  ending,
  endingText,
  legalMoves,
  type State,
} from '@xesmona/games/chess';
import { useMemo, useState } from 'react';
import { GameShell } from '../games/GameShell';
import { isMyTurn } from '../games/status';
import { useGame } from '../games/useGame';
import { tap } from '../telegram';
import { Board } from './Board';
import { Captured } from './Captured';
import { EndControls } from './EndControls';
import { CHESS_FEEDBACK } from './moments';
import { canAccept, offerText } from './offers';
import { piecesOf, plyOf } from './squares';

const SIDE_COLORS = { w: '#fdfcf8', b: '#0e1013' } as const;

export default function ChessScreen({ snapshot: lookup }: { snapshot: GameLookup }) {
  // The lookup's gameType picked this screen, so the state is chess'.
  const { snapshot, outcome, notice, channel, sending, play, clock } = useGame(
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
  const playing = snapshot.status === 'playing' && !end;
  // From the position and not the version, which the server's answer to a move changes: the piece
  // would slide twice.
  const ply = plyOf(state.fen);
  // The position a draw offer was switched on at, so that moving switches it off, and a refused
  // move, which goes back to that position, keeps it.
  const position = `${round}:${ply}`;
  const [offeringAt, setOfferingAt] = useState<string>();
  const offering = mine && offeringAt === position;
  const detail = end
    ? endingText(end)
    : playing && [check && 'Check!', offerText(state, you, offering)].filter(Boolean).join(' · ');

  return (
    <GameShell
      snapshot={snapshot}
      outcome={outcome}
      sending={sending}
      notice={notice}
      channel={channel}
      clock={clock}
      timeoutText="Running out of time loses, or draws if the other player has only a king, or a king and one bishop or knight."
      seatColor={(seat) => SIDE_COLORS[colorOf(state, seat)]}
      seatBelow={(seat) => <Captured by={colorOf(state, seat)} pieces={pieces} />}
      footer={(line) => (
        <div className="flex flex-col gap-3">
          <div className="text-center" aria-live="polite">
            <p className="text-lg font-semibold">{line}</p>
            {/* Its height is kept when empty: a check or an offer must not move the buttons. */}
            <p className="text-tg-hint min-h-5 text-sm">{detail}</p>
          </div>
          {playing && you !== null && (
            <EndControls
              // A rematch asks again.
              key={round}
              sending={sending}
              draws={snapshot.mode !== 'vs_bot'}
              canOffer={mine}
              offering={offering}
              onOffering={(on) => setOfferingAt(on ? position : undefined)}
              canAccept={canAccept(state, you)}
              onAction={(action) => void play(action)}
            />
          )}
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
        ply={ply}
        check={check}
        clocks={snapshot.clock !== null}
        onTap={tap}
        onMove={(move) => void play(offering ? { ...move, offerDraw: true } : move)}
      />
    </GameShell>
  );
}
