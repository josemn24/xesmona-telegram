// Resigning and draws, under the board (docs/games/chess.md). Always one row of two buttons, so
// asking first doesn't move anything. What ends the game appears on the other side from the button
// that asked, so a double tap can't confirm it. Against the bot there are no draw offers, and
// resigning keeps its place at the right.
import type { Action } from '@xesmona/games/chess';
import { useState } from 'react';

interface EndControlsProps {
  /** A move is on its way: nothing else can be sent. */
  sending: boolean;
  /** Against the bot there is nobody to agree a draw with. */
  draws: boolean;
  /** The player can move, so an offer can go with it. */
  canOffer: boolean;
  offering: boolean;
  onOffering: (on: boolean) => void;
  /** The other player's offer waits for an answer. */
  canAccept: boolean;
  onAction: (action: Action) => void;
}

const BUTTON = 'min-w-0 flex-1 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
const QUIET = `${BUTTON} bg-tg-surface`;
const STRONG = `${BUTTON} bg-tg-button text-tg-button-text`;

export function EndControls({
  sending,
  draws,
  canOffer,
  offering,
  onOffering,
  canAccept,
  onAction,
}: EndControlsProps) {
  const [asked, setAsked] = useState<Action['action'] | null>(null);
  // An offer that is gone can't be confirmed; resigning can, whoever's turn it is.
  const asking = asked === 'acceptDraw' && !canAccept ? null : asked;

  function confirm(action: Action['action']) {
    setAsked(null);
    onAction({ action });
  }
  const back = (
    <button key="back" type="button" className={QUIET} onClick={() => setAsked(null)}>
      Keep playing
    </button>
  );

  return (
    <div className="flex gap-2">
      {asking === 'resign' ? (
        <>
          <button
            key="confirm-resign"
            type="button"
            className={`${BUTTON} bg-red-600 text-white`}
            disabled={sending}
            onClick={() => confirm('resign')}
          >
            Yes, resign
          </button>
          {back}
        </>
      ) : asking === 'acceptDraw' ? (
        <>
          {back}
          <button
            key="confirm-draw"
            type="button"
            className={STRONG}
            disabled={sending}
            onClick={() => confirm('acceptDraw')}
          >
            Yes, draw
          </button>
        </>
      ) : (
        <>
          {!draws ? (
            <span className="flex-1 px-3" aria-hidden />
          ) : canAccept ? (
            <button
              key="accept"
              type="button"
              className={STRONG}
              disabled={sending}
              onClick={() => setAsked('acceptDraw')}
            >
              Accept draw
            </button>
          ) : (
            <button
              key="offer"
              type="button"
              aria-pressed={offering}
              className={offering ? STRONG : QUIET}
              disabled={!canOffer}
              onClick={() => onOffering(!offering)}
            >
              {offering ? 'Offering a draw' : 'Offer a draw'}
            </button>
          )}
          <button
            key="resign"
            type="button"
            className={QUIET}
            disabled={sending}
            onClick={() => setAsked('resign')}
          >
            Resign
          </button>
        </>
      )}
    </div>
  );
}
