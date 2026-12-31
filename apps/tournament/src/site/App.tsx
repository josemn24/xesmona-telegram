import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { QUALIFIERS } from '../rules/playoff';
import type { Tournament } from '../rules/types';
import { formatDateTime } from './format';
import {
  BracketSection,
  LatestResults,
  Participants,
  Rounds,
  Table,
  type Context,
} from './sections';
import { buildView } from './view';

const TABS = [
  { id: 'table', label: 'Clasificación' },
  { id: 'rounds', label: 'Jornadas' },
  { id: 'bracket', label: 'Eliminatorias' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const tabFromHash = (): TabId =>
  TABS.find((tab) => `#${tab.id}` === window.location.hash)?.id ?? 'table';

/**
 * The current time, ticking every 30 seconds so statuses and time left stay fresh; or a fixed
 * moment (a sample scenario in development).
 */
function useNow(fixed: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (fixed !== undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [fixed]);
  return fixed ?? now;
}

export interface AppProps {
  tournament: Tournament;
  /** A frozen clock, for a sample scenario. */
  fixedNow?: number;
  /** Shown above the page in development only: the sample picker. */
  devBar?: ReactNode;
}

export function App({ tournament, fixedNow, devBar }: AppProps) {
  const now = useNow(fixedNow);
  const [tab, setTab] = useState<TabId>(tabFromHash);
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const view = useMemo(() => buildView(tournament, now), [tournament, now]);
  const names = useMemo(
    () => new Map<string, string>(tournament.players.map((p) => [p.id, p.name])),
    [tournament],
  );
  const ctx: Context = { name: (id) => names.get(id) ?? id, timeZone: tournament.timeZone, now };

  const leaguePlayed = view.rounds.reduce((sum, r) => sum + r.played, 0);
  const leagueTotal = view.rounds.reduce((sum, r) => sum + r.matches.length, 0);
  const phase =
    leaguePlayed < leagueTotal
      ? `Liga · jornada ${view.currentRound ?? 1} de ${view.rounds.length}`
      : view.bracket.ties.find((t) => t.stage === 'final')?.winner
        ? 'Terminado'
        : ['dice', 'playing'].includes(view.bracket.playoff.state)
          ? 'Repesca'
          : 'Eliminatorias';
  const champion = view.bracket.ties.find((t) => t.stage === 'final')?.winner;

  return (
    <div className="mx-auto max-w-xl px-3 pt-[max(env(safe-area-inset-top),1rem)] pb-10">
      {devBar}
      <header className="mb-4 px-1">
        <h1 className="text-2xl font-bold tracking-tight">{tournament.name}</h1>
        <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">
          {view.drawn
            ? `${phase} · ${leaguePlayed}/${leagueTotal} partidos de liga jugados`
            : `${tournament.players.length} participantes · sorteo pendiente`}
        </p>
        {champion && (
          <p className="mt-2 rounded-xl bg-amber-50 p-3 text-center font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            🏆 ¡{ctx.name(champion)} gana {tournament.name}!
          </p>
        )}
      </header>

      <div className="mb-5">
        <LatestResults latest={view.latest} ctx={ctx} />
      </div>

      <nav className="sticky top-0 z-10 -mx-3 mb-3 bg-stone-50/90 px-3 py-2 backdrop-blur dark:bg-stone-950/90">
        <div className="flex rounded-lg bg-stone-200/70 p-1 dark:bg-stone-800">
          {TABS.map(({ id, label }) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={() => setTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`flex-1 rounded-md py-1.5 text-center text-sm font-medium transition-colors ${
                tab === id
                  ? 'bg-white shadow-sm dark:bg-stone-700'
                  : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              {label}
            </a>
          ))}
        </div>
      </nav>

      {tab === 'table' &&
        (view.drawn ? (
          <Table
            table={view.table}
            playoff={view.bracket.playoff}
            ctx={ctx}
            qualifiers={QUALIFIERS}
          />
        ) : (
          <Participants players={tournament.players} qualifiers={QUALIFIERS} />
        ))}
      {tab === 'rounds' && <Rounds view={view} ctx={ctx} />}
      {tab === 'bracket' && <BracketSection view={view} ctx={ctx} />}

      <footer className="mt-8 px-1 text-center text-xs text-stone-400 dark:text-stone-500">
        Hora en Madrid · hora de la página: {formatDateTime(now, tournament.timeZone)}
      </footer>
    </div>
  );
}
