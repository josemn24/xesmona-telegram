// Draws the league schedule (ADR 0021): shuffles the players with a seed, takes the first rounds
// of a circle-method round-robin and proposes a start time per round (and a game, if given:
// games can also be announced later, round by round). It prints `rounds` and
// `matches` to paste into src/data/tournament.ts; nothing is computed on build, so a change to
// the code can never move a match. Run it again with the same options to repeat the draw.
//
//   pnpm --filter @xesmona/tournament schedule --seed 2027 --rounds 6 --from 2027-01-11 \
//     --time 20:00 --days mon,tue,thu,fri --games four,walls,wallsrace,boxes,fleet,caps
import { parseArgs } from 'node:util';
import { tournament } from '../src/data/tournament';
import { roundRobin, shuffle } from '../src/rules/schedule';
import { proposeStarts, WEEKDAYS, type Weekday } from '../src/rules/time';
import { GAMES, type CompetitiveGame } from '../src/rules/types';

const { values } = parseArgs({
  options: {
    seed: { type: 'string' },
    rounds: { type: 'string', default: '6' },
    from: { type: 'string' },
    time: { type: 'string', default: '20:00' },
    days: { type: 'string', default: 'mon,tue,thu,fri' },
    games: { type: 'string' },
  },
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const seed = values.seed === undefined ? Math.floor(Math.random() * 1e9) : Number(values.seed);
if (!Number.isInteger(seed)) fail(`--seed must be an integer, got ${values.seed}`);
const rounds = Number(values.rounds);
const days = values.days.split(',') as Weekday[];
if (days.some((day) => !WEEKDAYS.includes(day))) fail(`--days takes ${WEEKDAYS.join(',')}`);
const games = (values.games?.split(',') ?? []) as CompetitiveGame[];
for (const game of games) {
  if (!(game in GAMES) || !GAMES[game].competitive) {
    fail(`--games takes competitive games only, got ${game}`);
  }
}

const order = shuffle(
  tournament.players.map((player) => player.id),
  seed,
);
const schedule = roundRobin(order, rounds);
const starts = values.from
  ? proposeStarts({
      from: values.from,
      time: values.time,
      weekdays: days,
      count: rounds,
      timeZone: tournament.timeZone,
    })
  : [];

const lines: string[] = [];
const command = [
  `--seed ${seed}`,
  `--rounds ${rounds}`,
  values.from && `--from ${values.from} --time ${values.time} --days ${values.days}`,
  values.games && `--games ${values.games}`,
].filter(Boolean);
lines.push(`  // Draw: pnpm --filter @xesmona/tournament schedule ${command.join(' ')}`);
lines.push('  rounds: [');
schedule.forEach((_, i) => {
  const start = starts[i] ? `, start: '${starts[i]}'` : '';
  const game = games.length > 0 ? `, game: '${games[i % games.length]}'` : '';
  lines.push(`    { number: ${i + 1}${game}${start} },`);
});
lines.push('  ],');
lines.push('  matches: [');
for (const round of schedule) {
  round.forEach((match, i) => {
    lines.push(
      `    { id: 'r${match.round}m${i + 1}', round: ${match.round}, home: '${match.home}', away: '${match.away}' },`,
    );
  });
}
lines.push('  ],');
console.log(lines.join('\n'));
