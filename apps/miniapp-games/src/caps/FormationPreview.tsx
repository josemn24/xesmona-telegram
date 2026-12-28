// One formation drawn to scale on the player's own half, for the setup cards (ADR 0023). Always
// with the own goal at the bottom, as the player sees their team on the pitch. Needs `PitchDefs`
// mounted once on the page: several previews share its gradients.
import type { Seat } from '@xesmona/games';
import type { FormationId } from '@xesmona/games/caps';
import { memo } from 'react';
import { previewCaps } from './formations';
import { Token } from '../slingshot/Token';
import { Field } from './Pitch';

// The own half from the halfway line, with the lawn's apron and the goal's depth.
const VIEW = { x: -16, y: 470, width: 632, height: 580 };

export const FormationPreview = memo(function FormationPreview({
  formation,
  seat,
}: {
  formation: FormationId;
  /** Whose colours the caps take. */
  seat: Seat;
}) {
  return (
    <svg
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
      className="block w-full"
      aria-hidden
    >
      <Field defs={false} />
      {previewCaps(formation).map(({ x, y }, i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <Token seat={seat} />
        </g>
      ))}
    </svg>
  );
});
