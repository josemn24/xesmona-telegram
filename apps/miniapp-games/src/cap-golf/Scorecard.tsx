import type { Seat } from '@xesmona/games';
import { HOLES, totalOf, type State } from '@xesmona/games/cap-golf';
import { colours } from '../slingshot/Token';

/** Both players' shots on the holes played so far, over the board. */
export function Scorecard({
  title,
  strokes,
  holes,
  names,
}: {
  title: string;
  strokes: State['strokes'];
  /** How many holes are finished. The others show a dash. */
  holes: number;
  names: readonly [string, string];
}) {
  return (
    <div className="golf-card bg-tg-surface rounded-2xl p-4 text-sm shadow-xl" data-scorecard="">
      <table className="w-full text-center tabular-nums">
        <caption className="pb-2 text-base font-semibold">{title}</caption>
        <thead className="text-tg-hint">
          <tr>
            <th scope="col" className="text-left font-normal">
              Hole
            </th>
            {HOLES.map((_, i) => (
              <th key={i} scope="col" className="w-8 font-normal">
                {i + 1}
              </th>
            ))}
            <th scope="col" className="w-12 font-normal">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {([0, 1] satisfies Seat[]).map((seat) => (
            <tr key={seat}>
              <th scope="row" className="max-w-0 truncate py-1 text-left font-semibold">
                <span
                  className="mr-2 inline-block size-3 rounded-full"
                  style={{ background: colours[seat] }}
                  aria-hidden
                />
                {names[seat]}
              </th>
              {strokes[seat].map((n, i) => (
                <td key={i}>{i < holes ? n : '–'}</td>
              ))}
              <td className="text-base font-bold">{totalOf({ strokes }, seat)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
