// The takes that are a drawing with a text: 1, 7, 11 and 12.
import { Caption } from '../components/caption';
import { Still } from '../components/still';
import type { TakeProps } from '../invitation';
import { COLORS, TEXT } from '../theme';

export function Opening() {
  return (
    <>
      <Still image="01-xes-scroll" zoom={[1, 1.12]} origin="50% 40%" />
      <Caption from={0.6}>La sobremesa se juega</Caption>
    </>
  );
}

/** Everything stops: no snow and no zoom. The word lands with the voice. */
export function Commitment({ plan }: TakeProps) {
  return (
    <>
      <Still image="07-xes-commitment" zoom={[1, 1]} />
      <Caption ribbon size={150} from={plan.lines[1]!.start}>
        Compromiso
      </Caption>
    </>
  );
}

export function EmptyChair() {
  return (
    <>
      <Still image="11-empty-chair" origin="50% 35%" />
      <Caption from={1}>Tu rival cuenta contigo</Caption>
    </>
  );
}

export function Invite({ plan }: TakeProps) {
  return (
    <>
      <Still image="12-xes-invitation" zoom={[1, 1.06]} origin="50% 80%">
        <div
          style={{
            ...TEXT,
            position: 'absolute',
            top: '70.5%',
            width: '100%',
            textAlign: 'center',
            fontSize: 120,
            fontStyle: 'italic',
            color: COLORS.ink,
          }}
        >
          Tú
        </div>
      </Still>
      <Caption ribbon at={1085} size={130} from={plan.lines[1]!.start}>
        ¿Te apuntas?
      </Caption>
    </>
  );
}
