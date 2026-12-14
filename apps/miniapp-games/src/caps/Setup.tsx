// The formation setup before each Cap Football round (ADR 0023): four cards to choose from, then
// the player's own formation while the other player chooses. The opponent's choice is never in
// the view, only whether they have chosen.
import type { Seat } from '@xesmona/games';
import { FORMATION_IDS, type FormationId } from '@xesmona/games/caps';
import { useState } from 'react';
import { FormationPreview } from './FormationPreview';
import { FORMATION_TEXT } from './formations';
import { PitchDefs, colours } from './Pitch';

interface SetupProps {
  phase: 'choose' | 'waiting' | 'watching';
  /** The viewer's seat; null for a spectator. */
  seat: Seat | null;
  /** The viewer's confirmed formation, once in. */
  chosen: FormationId | null;
  /** The card selected when the screen opens: the last choice on this device. */
  initial: FormationId;
  sending: boolean;
  onConfirm?: ((formation: FormationId) => void) | undefined;
}

export function Setup({ phase, seat, chosen, initial, sending, onConfirm }: SetupProps) {
  const [selected, setSelected] = useState(initial);
  // Spectators see the pitch's own colours; a player sees their team in theirs.
  const colourSeat: Seat = seat ?? 0;
  const ring = colours[colourSeat];

  if (phase !== 'choose') {
    const own = phase === 'waiting' ? chosen : null;
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4">
        <PitchDefs />
        {own ? (
          <figure className="flex w-full max-w-64 flex-col items-center gap-2">
            <div className="w-full overflow-hidden rounded-2xl">
              <FormationPreview formation={own} seat={colourSeat} />
            </div>
            <figcaption className="text-tg-hint text-sm">
              Your formation: {FORMATION_TEXT[own].name} · {FORMATION_TEXT[own].shape}
            </figcaption>
          </figure>
        ) : (
          <p className="text-tg-hint text-center text-sm">
            Both formations are revealed at the kick-off.
          </p>
        )}
      </div>
    );
  }

  const name = FORMATION_TEXT[selected].name;
  return (
    <form
      className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col gap-3 overflow-y-auto px-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!sending) onConfirm?.(selected);
      }}
    >
      <PitchDefs />
      <fieldset
        className="grid grid-cols-2 gap-2"
        disabled={sending}
        role="radiogroup"
        aria-label="Choose your formation"
      >
        {FORMATION_IDS.map((id) => {
          const text = FORMATION_TEXT[id];
          const checked = id === selected;
          return (
            <label
              key={id}
              className="bg-tg-surface has-focus-visible:outline-tg-link relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
              style={{ borderColor: checked ? ring : 'transparent' }}
            >
              <input
                type="radio"
                name="formation"
                value={id}
                checked={checked}
                onChange={() => setSelected(id)}
                className="sr-only"
                aria-label={`${text.name}, ${text.shape}`}
                aria-describedby={`formation-${id}-line`}
              />
              <FormationPreview formation={id} seat={colourSeat} />
              <span className="flex flex-col gap-0.5 px-2 py-1.5">
                <span className="flex items-baseline justify-between gap-1">
                  <span className="font-semibold">{text.name}</span>
                  <span className="text-tg-hint text-xs tabular-nums">{text.shape}</span>
                </span>
                <span id={`formation-${id}-line`} className="text-tg-hint text-xs leading-snug">
                  {text.line}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <button
        type="submit"
        disabled={sending}
        className="bg-tg-button text-tg-button-text rounded-xl px-4 py-3 font-semibold disabled:opacity-60"
      >
        {sending ? 'Sending…' : `Play ${name}`}
      </button>
    </form>
  );
}
