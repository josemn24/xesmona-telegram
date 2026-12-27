// The page's sections: latest results, the table, the rounds and the bracket (texts in
// Spanish, ADR 0021).
import type { Source, Tie } from '../rules/bracket';
import type { StandingsRow } from '../rules/standings';
import { toMillis } from '../rules/time';
import { GAMES, type Player, type Round, type Side, type Stage } from '../rules/types';
import { formatDateTime, formatWindow, resultText, statusLabel, winningSide } from './format';
import { Card, GameBadge, GameLinkButton, Pill, SectionTitle } from './ui';
import type { MatchView, RoundView, View } from './view';

export interface Context {
  name: (id: string) => string;
  timeZone: string;
  now: number;
}

// ---------------------------------------------------------------- matches

function MatchRow({
  view,
  ctx,
  round,
}: {
  view: MatchView;
  ctx: Context;
  /** Names the round, in a list that mixes several. */
  round?: Round;
}) {
  const { match, status } = view;
  const win = match.result === undefined ? undefined : winningSide(match.result);
  const when = formatWindow(status, ctx.timeZone);
  const side = (s: Side) => (
    <span
      className={
        win === undefined ? '' : win === s ? 'font-semibold' : 'text-stone-500 dark:text-stone-400'
      }
    >
      {ctx.name(match[s])}
    </span>
  );
  return (
    <li className="py-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 truncate">
          {side('home')}
          <span className="mx-1.5 text-xs text-stone-400">vs</span>
          {side('away')}
        </div>
        {match.link && <GameLinkButton href={match.link} />}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
        {match.result !== undefined ? (
          <span className="font-medium text-stone-700 dark:text-stone-200">
            {resultText(match.result, ctx.name(match.home), ctx.name(match.away))}
          </span>
        ) : (
          <Pill label={statusLabel(status, ctx.now)} />
        )}
        {round && (
          <span>
            Jornada {round.number}
            {round.game && ` · ${GAMES[round.game].name}`}
          </span>
        )}
        {match.result === undefined && when && <span>{when}</span>}
        {view.moved && match.result === undefined && (
          <span className="text-warn dark:text-amber-300">· reprogramado</span>
        )}
      </div>
    </li>
  );
}

export function LatestResults({ latest, ctx }: { latest: MatchView[]; ctx: Context }) {
  if (latest.length === 0) return null;
  return (
    <section>
      <SectionTitle>Últimos resultados</SectionTitle>
      <Card className="py-0">
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {latest.map((view) => (
            <MatchRow key={view.match.id} view={view} ctx={ctx} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------- table

/** Stands in for the table before the draw, when there are no places to show yet. */
export function Participants({
  players,
  qualifiers,
}: {
  players: readonly Player[];
  qualifiers: number;
}) {
  return (
    <section>
      <SectionTitle hint={`Los ${qualifiers} primeros pasarán a eliminatorias`}>
        Participantes
      </SectionTitle>
      <Card>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          {players.map((player) => (
            <li key={player.id} className="truncate font-medium">
              {player.name}
            </li>
          ))}
        </ul>
      </Card>
      <p className="mt-2 px-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
        Por orden alfabético. La clasificación aparecerá aquí después del sorteo.
      </p>
    </section>
  );
}

export function Table({
  table,
  ctx,
  qualifiers,
}: {
  table: StandingsRow[];
  ctx: Context;
  qualifiers: number;
}) {
  const th = 'px-1.5 py-2 text-right font-medium';
  const td = 'px-1.5 py-2 text-right';
  // Nobody is in the top places until there is a result.
  const ranked = table.some((row) => row.played > 0);
  return (
    <section>
      <SectionTitle hint={`Los ${qualifiers} primeros pasan a eliminatorias`}>
        Clasificación
      </SectionTitle>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="text-xs text-stone-500 dark:text-stone-400">
            <tr className="border-b border-stone-200 dark:border-stone-800">
              <th className="py-2 pr-1 pl-3 text-left font-medium">#</th>
              <th className="px-1.5 py-2 text-left font-medium">Jugador</th>
              <th className={th} title="Partidos jugados">
                PJ
              </th>
              <th className={th} title="Ganados">
                G
              </th>
              <th className={th} title="Empatados">
                E
              </th>
              <th className={th} title="Perdidos">
                P
              </th>
              <th className={th} title="Puntos">
                Pts
              </th>
              <th className={`${th} pr-3`} title="Suma de los puntos de los rivales">
                Riv
              </th>
            </tr>
          </thead>
          <tbody>
            {table.map((row, i) => {
              const qualified = ranked && i < qualifiers;
              const cut = ranked && i === qualifiers - 1 && table.length > qualifiers;
              return (
                <tr
                  key={row.player}
                  className={`${cut ? 'border-b-2 border-dashed border-stone-300 dark:border-stone-700' : 'border-b border-stone-100 last:border-0 dark:border-stone-800'}`}
                >
                  <td className="relative py-2 pr-1 pl-3 text-left text-stone-500 dark:text-stone-400">
                    {qualified && (
                      <span className="bg-accent absolute inset-y-1 left-0 w-1 rounded-r" />
                    )}
                    {row.shared ? `=${row.position}` : row.position}
                  </td>
                  <td className="max-w-[9rem] truncate px-1.5 py-2 text-left font-medium">
                    {ctx.name(row.player)}
                  </td>
                  <td className={td}>{row.played}</td>
                  <td className={td}>{row.won}</td>
                  <td className={td}>{row.drawn}</td>
                  <td className={td}>{row.lost}</td>
                  <td className={`${td} font-semibold`}>{row.points}</td>
                  <td className={`${td} pr-3 text-stone-500 dark:text-stone-400`}>
                    {row.opponentsPoints}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <p className="mt-2 px-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
        3 puntos por victoria y 1 por empate. Los empates a puntos se deshacen por los partidos
        entre los empatados (si se han enfrentado todos), luego por los puntos de los rivales (Riv),
        luego por victorias y, por último, con un desempate a Rock, paper, scissors: una partida
        entre dos, o una miniliga si son más. «=» indica un puesto compartido.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------- rounds

function RoundSection({ view, ctx, open }: { view: RoundView; ctx: Context; open: boolean }) {
  const { round, matches, played } = view;
  return (
    <details
      open={open}
      className="group rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="font-semibold">Jornada {round.number}</span>
            <GameBadge game={round.game} />
          </div>
          <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
            {round.start
              ? `Desde el ${formatDateTime(toMillis(round.start), ctx.timeZone)}`
              : 'Fecha por confirmar'}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
          {matches.length > 0 && `${played}/${matches.length}`}
          <span className="transition-transform group-open:rotate-180">▾</span>
        </div>
      </summary>
      <ul className="divide-y divide-stone-100 border-t border-stone-100 px-3 dark:divide-stone-800 dark:border-stone-800">
        {matches.length === 0 && (
          <li className="py-2.5 text-sm text-stone-500 dark:text-stone-400">
            Partidos pendientes del sorteo
          </li>
        )}
        {matches.map((m) => (
          <MatchRow key={m.match.id} view={m} ctx={ctx} />
        ))}
      </ul>
    </details>
  );
}

/** Matches past their recommended day: they pile up from several rounds until the league closes. */
function PendingMatches({ view, ctx }: { view: View; ctx: Context }) {
  if (view.pending.length === 0) return null;
  return (
    <div className="mb-5">
      <SectionTitle hint={`${view.pending.length} sin jugar`}>Partidos atrasados</SectionTitle>
      <Card className="py-0">
        <ul className="divide-y divide-stone-100 dark:divide-stone-800">
          {view.pending.map((m) => {
            const round = view.rounds.find((r) => r.round.number === m.match.round)?.round;
            return <MatchRow key={m.match.id} view={m} ctx={ctx} {...(round && { round })} />;
          })}
        </ul>
      </Card>
    </div>
  );
}

export function Rounds({ view, ctx }: { view: View; ctx: Context }) {
  return (
    <section>
      <PendingMatches view={view} ctx={ctx} />
      <SectionTitle hint="El local aparece primero">Jornadas</SectionTitle>
      <div className="space-y-2">
        {view.rounds.map((round) => (
          <RoundSection
            key={round.round.number}
            view={round}
            ctx={ctx}
            open={round.round.number === view.currentRound}
          />
        ))}
      </div>
      <p className="mt-2 px-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
        El jugador local envía el comando de la jornada en el grupo y pulsa ⏱ Competitive antes de
        que se una el rival. Se recomienda jugar en las 24 horas siguientes al inicio de la jornada,
        pero vale cualquier día hasta que se cierre la liga, antes de las eliminatorias. Al
        cerrarla, un partido sin jugar da 3 puntos a quien se presentó, o 0 a ambos si no se
        presentó ninguno. Las horas son de Madrid.
      </p>
      <p className="mt-2 px-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
        Lo normal es jugar en competitivo. Si los dos jugadores están de acuerdo, también vale en
        casual, sin reloj; si no hay acuerdo, se juega en competitivo. Si una partida casual sigue
        sin terminar al cerrarse la liga, el organizador decide el resultado.
      </p>
    </section>
  );
}

// ---------------------------------------------------------------- bracket

const STAGES: { stage: Stage; title: string }[] = [
  { stage: 'quarter', title: 'Cuartos de final' },
  { stage: 'semi', title: 'Semifinales' },
  { stage: 'final', title: 'Final' },
];

function sourceText(source: Source): string {
  if ('seed' in source) return `${source.seed}.º de la liga`;
  const labels: Record<string, string> = {
    qf1: 'cuartos 1',
    qf2: 'cuartos 2',
    qf3: 'cuartos 3',
    qf4: 'cuartos 4',
    sf1: 'semifinal 1',
    sf2: 'semifinal 2',
  };
  return `Ganador de ${labels[source.winnerOf]}`;
}

function TieCard({
  tie,
  ctx,
  seedOf,
}: {
  tie: Tie;
  ctx: Context;
  seedOf: (id: string) => number | undefined;
}) {
  const side = (s: Side) => {
    const player = tie[s];
    const from = s === 'home' ? tie.homeFrom : tie.awayFrom;
    const won = tie.winner !== undefined && tie.winner === player;
    const lost = tie.winner !== undefined && !won;
    const seed = player ? seedOf(player) : undefined;
    return (
      <div
        className={`flex items-center justify-between gap-2 py-1 ${lost ? 'text-stone-400 dark:text-stone-500' : ''}`}
      >
        <span
          className={`truncate ${won ? 'font-semibold' : ''} ${player ? '' : 'text-stone-400 italic dark:text-stone-500'}`}
        >
          {player ? ctx.name(player) : sourceText(from)}
        </span>
        <span className="shrink-0 text-xs text-stone-400">
          {won && <span className="text-live mr-1 dark:text-emerald-300">✓</span>}
          {seed !== undefined && `#${seed}`}
        </span>
      </div>
    );
  };
  const decided =
    tie.decidedBy === 'noShow'
      ? 'por incomparecencia'
      : tie.decidedBy === 'deadline'
        ? 'plazo vencido: pasa el mejor clasificado'
        : undefined;
  const when = tie.winner === undefined ? formatWindow(tie.status, ctx.timeZone) : undefined;
  return (
    <Card>
      {side('home')}
      <div className="border-t border-stone-100 dark:border-stone-800" />
      {side('away')}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
        {tie.winner === undefined && <Pill label={statusLabel(tie.status, ctx.now)} />}
        {decided && <span>{decided}</span>}
        {when && <span>{when}</span>}
      </div>
      {tie.games.length > 0 && (
        <ol className="mt-1.5 space-y-0.5 text-xs text-stone-500 dark:text-stone-400">
          {tie.games.map((game, i) => (
            <li key={i} className="flex items-center justify-between gap-2">
              <span>
                Partida {i + 1}:{' '}
                {game.result === 'draw' ? 'empate' : `ganó ${ctx.name(tie[game.result] ?? '')}`}
              </span>
              {game.link && <GameLinkButton href={game.link} />}
            </li>
          ))}
        </ol>
      )}
      {tie.winner === undefined && tie.games.length > 0 && tie.home && tie.away && (
        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
          Se repite: empieza {ctx.name(tie[tie.nextFirst]!)}.
        </p>
      )}
    </Card>
  );
}

export function BracketSection({ view, ctx }: { view: View; ctx: Context }) {
  const { bracket } = view;
  const seedOf = (id: string) => {
    const i = bracket.seeds.indexOf(id);
    return i === -1 ? undefined : i + 1;
  };
  return (
    <section className="space-y-4">
      {bracket.provisional && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {bracket.seeds.length === 0
            ? 'Los cruces saldrán de la clasificación final de la liga.'
            : bracket.leagueOver
              ? 'Provisional: la liga ha terminado, pero falta un desempate para fijar los 8 primeros y su orden.'
              : 'Provisional: la liga aún no ha terminado, así que estos son los 8 primeros de ahora y pueden cambiar.'}
        </p>
      )}
      {STAGES.map(({ stage, title }) => {
        const ties = bracket.ties.filter((t) => t.stage === stage);
        const game = ties[0]?.game;
        return (
          <div key={stage}>
            <SectionTitle hint={<GameBadge game={game} />}>{title}</SectionTitle>
            <div className="grid gap-2 sm:grid-cols-2">
              {ties.map((tie) => (
                <TieCard key={tie.id} tie={tie} ctx={ctx} seedOf={seedOf} />
              ))}
            </div>
          </div>
        );
      })}
      <p className="px-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
        Una partida por eliminatoria, con 24 horas para jugarla; el mejor clasificado (#) es local y
        empieza. Un empate se repite empezando el otro jugador. Si vence el plazo sin ganador, pasa
        el mejor clasificado.
      </p>
    </section>
  );
}
