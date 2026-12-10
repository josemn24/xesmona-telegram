// Development only: pick a sample scenario with `?sample=<id>`. main.tsx loads this module only
// when import.meta.env.DEV is true, so neither it nor the samples reach the production build.
import { SAMPLES } from '../data/samples';
import { toMillis } from '../rules/time';
import type { Tournament } from '../rules/types';
import type { AppProps } from './App';

const LIVE = 'live';

function SamplePicker({ current }: { current: string }) {
  const sample = SAMPLES.find((s) => s.id === current);
  const choose = (id: string) => {
    const url = new URL(window.location.href);
    if (id === LIVE) url.searchParams.delete('sample');
    else url.searchParams.set('sample', id);
    window.location.assign(url);
  };
  return (
    <div className="mb-4 rounded-xl border border-dashed border-violet-400 p-2 text-xs text-violet-800 dark:border-violet-500 dark:text-violet-200">
      <label className="flex items-center gap-2">
        <span className="font-semibold">Dev · data</span>
        <select
          value={current}
          onChange={(event) => choose(event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-violet-300 bg-white px-1.5 py-1 text-stone-900 dark:border-violet-700 dark:bg-stone-900 dark:text-stone-100"
        >
          <option value={LIVE}>Live data (tournament.ts, real clock)</option>
          {SAMPLES.map((s) => (
            <option key={s.id} value={s.id}>
              Sample: {s.title}
            </option>
          ))}
        </select>
      </label>
      {sample && (
        <p className="mt-1">
          {sample.description}. Clock frozen at {sample.now}.
        </p>
      )}
    </div>
  );
}

/** The App's props for the sample named in the URL, or the live data with a picker. */
export function devProps(live: Tournament): AppProps {
  const id = new URLSearchParams(window.location.search).get('sample');
  const sample = SAMPLES.find((s) => s.id === id);
  if (!sample) return { tournament: live, devBar: <SamplePicker current={LIVE} /> };
  return {
    tournament: sample.tournament,
    fixedNow: toMillis(sample.now),
    devBar: <SamplePicker current={sample.id} />,
  };
}
