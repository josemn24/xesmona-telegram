// The admin metrics panel (ADR 0020): one screen of aggregates for a period of 7, 30 or 90 days.
import { ADMIN_PERIODS, type AdminMetrics, type AdminPeriodDays } from '@xesmona/games/api';
import { useEffect, useState, type ReactNode } from 'react';
import { AdminApiError, fetchMetrics } from './api';
import { Line, SplitBars, StackedBar } from './charts';
import { change, formatCount, gameName, isEmptyPeriod, languageName, weekLabel } from './format';
import { SAMPLE_METRICS } from './sample';

/** `?sample` in development: sample metrics with no server (sample.ts). */
const useSample = import.meta.env.DEV && new URLSearchParams(window.location.search).has('sample');

type Result = { key: string } & ({ metrics: AdminMetrics } | { error: AdminApiError });

async function load(days: AdminPeriodDays): Promise<AdminMetrics> {
  if (useSample) return { ...SAMPLE_METRICS, period: { ...SAMPLE_METRICS.period, days } };
  return fetchMetrics(days);
}

export function App() {
  const [days, setDays] = useState<AdminPeriodDays>(30);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();
  const key = `${days}:${attempt}`;

  useEffect(() => {
    let current = true;
    load(days).then(
      (metrics) => current && setResult({ key, metrics }),
      (error: unknown) =>
        current &&
        setResult({
          key,
          error: error instanceof AdminApiError ? error : new AdminApiError(0, 'error'),
        }),
    );
    return () => {
      current = false;
    };
  }, [days, key]);

  // The last answer stays on screen, dimmed, while another period loads.
  const loading = result?.key !== key;
  return (
    <main className="mx-auto max-w-xl px-4 pt-4 pb-10">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Metrics</h1>
        <PeriodPicker days={days} onChange={setDays} />
      </header>
      {!result ? (
        <Skeleton />
      ) : 'error' in result ? (
        <ErrorState error={result.error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <div className={loading ? 'opacity-50 transition-opacity' : 'transition-opacity'}>
          <Panel metrics={result.metrics} />
        </div>
      )}
    </main>
  );
}

function PeriodPicker({
  days,
  onChange,
}: {
  days: AdminPeriodDays;
  onChange: (days: AdminPeriodDays) => void;
}) {
  return (
    <div
      className="bg-tg-surface flex rounded-lg p-0.5 text-sm"
      role="radiogroup"
      aria-label="Period"
    >
      {ADMIN_PERIODS.map((option) => (
        <button
          key={option}
          role="radio"
          aria-checked={option === days}
          onClick={() => onChange(option)}
          className={`rounded-md px-3 py-1 ${
            option === days ? 'bg-tg-button text-tg-button-text font-medium' : 'text-tg-hint'
          }`}
        >
          {option} d
        </button>
      ))}
    </div>
  );
}

function Panel({ metrics: m }: { metrics: AdminMetrics }) {
  const empty = isEmptyPeriod(m);
  return (
    <div className="space-y-4">
      <section className="grid grid-cols-2 gap-3">
        <Tile label="Active players" count={m.totals.activePlayers} />
        <Tile label="Active groups" count={m.totals.activeGroups} />
        <Tile label="Games started" count={m.totals.gamesStarted} />
        <Tile label="New users" count={m.totals.newUsers} />
      </section>
      <p className="text-tg-hint -mt-2 text-xs">Compared with the {m.period.days} days before.</p>

      <Card title="Weekly players" note="Last 12 weeks, UTC">
        <Line
          points={m.weeklyPlayers.map((w) => ({ label: weekLabel(w.week), value: w.players }))}
        />
      </Card>

      {empty ? (
        <Card title={`No games in the last ${m.period.days} days`}>
          <p className="text-tg-hint text-sm">Nobody started a game or made a move.</p>
        </Card>
      ) : (
        <>
          <Card title="Games">
            <SplitBars
              series={['vs a person', 'vs the bot']}
              rows={m.byGame.map((g) => ({
                label: gameName(g.gameType),
                values: [g.pvp, g.vsBot],
              }))}
            />
          </Card>
          <Card title="Where games start">
            <StackedBar
              parts={[
                { label: '@bot in a chat', value: m.origin.inline },
                { label: 'Command in a group', value: m.origin.group },
                { label: 'Command in private', value: m.origin.private },
              ]}
            />
          </Card>
          <Card title="Invitations by command">
            <StackedBar
              parts={[
                { label: 'Someone joined', value: m.invitations.joined },
                { label: 'Played vs the bot', value: m.invitations.vsBot },
                { label: 'Nobody answered', value: m.invitations.unanswered },
                { label: 'Still waiting', value: m.invitations.waiting },
              ]}
            />
          </Card>
          <Card title="How started games end">
            <StackedBar
              parts={[
                { label: 'Finished', value: m.completion.finished },
                { label: 'Abandoned', value: m.completion.expired },
                { label: 'In progress', value: m.completion.playing },
              ]}
            />
          </Card>
          <Card title="Bot levels">
            <Rows
              rows={[
                ['Easy', m.botLevels.easy],
                ['Normal', m.botLevels.normal],
                ['Hard', m.botLevels.hard],
              ]}
            />
          </Card>
          <Card title="Competitive games">
            <Rows
              rows={[
                ['Played to the end', m.competitive.outcome],
                ['Lost on time', m.competitive.flag],
                ['Lobby cancelled', m.competitive.cancelled],
                ['Abandoned', m.competitive.expired],
                ['Not over yet', m.competitive.open],
              ]}
            />
          </Card>
        </>
      )}

      <Card title="Languages" note="All users, all time">
        <Rows rows={m.languages.slice(0, 8).map((l) => [languageName(l.language), l.users])} />
      </Card>

      <p className="text-tg-hint text-xs">
        Groups count only games started with a command: @bot games don't say their chat.
      </p>
    </div>
  );
}

function Tile({ label, count }: { label: string; count: AdminMetrics['totals']['activePlayers'] }) {
  const delta = change(count.current, count.previous);
  const color =
    delta.trend === 'up'
      ? 'text-admin-up'
      : delta.trend === 'down'
        ? 'text-admin-down'
        : 'text-tg-hint';
  return (
    <div className="bg-tg-surface rounded-xl p-3">
      <div className="text-tg-hint text-xs">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{formatCount(count.current)}</div>
      <div className={`text-xs tabular-nums ${color}`}>
        {delta.text}
        <span className="text-tg-hint"> · was {formatCount(count.previous)}</span>
      </div>
    </div>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="bg-tg-surface rounded-xl p-4">
      <h2 className="mb-3 flex items-baseline justify-between gap-2 text-sm font-semibold">
        {title}
        {note && <span className="text-tg-hint text-xs font-normal">{note}</span>}
      </h2>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: [string, number][] }) {
  if (rows.length === 0) return <p className="text-tg-hint text-sm">None yet.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {rows.map(([label, value]) => (
        <li key={label} className="flex justify-between">
          <span>{label}</span>
          <span className="tabular-nums">{formatCount(value)}</span>
        </li>
      ))}
    </ul>
  );
}

function Skeleton() {
  return (
    <div className="grid animate-pulse grid-cols-2 gap-3" aria-label="Loading">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-tg-surface h-24 rounded-xl" />
      ))}
      <div className="bg-tg-surface col-span-2 h-40 rounded-xl" />
    </div>
  );
}

function ErrorState({ error, onRetry }: { error: AdminApiError; onRetry: () => void }) {
  const message =
    error.status === 403
      ? 'This panel is only for admins.'
      : error.status === 401
        ? 'Open this panel from the bot with /admin.'
        : error.code === 'offline'
          ? 'Could not reach the server.'
          : 'Something went wrong loading the metrics.';
  const canRetry = error.status !== 403 && error.status !== 401;
  return (
    <div className="bg-tg-surface rounded-xl p-6 text-center">
      <p>{message}</p>
      {canRetry && (
        <button
          onClick={onRetry}
          className="bg-tg-button text-tg-button-text mt-4 rounded-lg px-4 py-2 text-sm font-medium"
        >
          Retry
        </button>
      )}
    </div>
  );
}
