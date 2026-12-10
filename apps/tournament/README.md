# Friends' tournament site

A public, read-only page for a one-off tournament among friends
([ADR 0021](../../docs/adr/0021-friends-tournament-site.md),
[plan](../../docs/plans/friends-tournament.md)): a 7-round league with one table, then
single-game knockouts for the top 8. It is served by `apps/server` at `/apps/tournament/`. The
page's texts are in Spanish, the group's language (game names stay as the bot shows them); the
code, the data file's comments and this README are in English.

Everything the page shows comes from one hand-edited file,
[`src/data/tournament.ts`](src/data/tournament.ts). It holds only facts and the organiser's
decisions; the table, the tiebreakers, the statuses and the bracket are computed by the pure
functions in `src/rules/`.

## Commands

- `pnpm --filter @xesmona/tournament dev`: the site at http://localhost:5175/apps/tournament/.
- `pnpm --filter @xesmona/tournament test`: the rules and the checks on the data file.
- `pnpm --filter @xesmona/tournament schedule …`: the draw (below).

## Sample scenarios

`src/data/samples/` holds made-up scenarios for trying the page locally. In development, pick
one with the "Dev · data" selector at the top of the page, or with `?sample=<id>` in the URL:

| id             | What it shows                                                                  |
| -------------- | ------------------------------------------------------------------------------ |
| `before-start` | Draw published, no results; some rounds without a date or a game               |
| `mid-league`   | Round 2 of 7: forfeits, a moved match, an overdue match, games to be announced |
| `league-done`  | League over, players level at the cut; quarter-finals in every state           |
| `finished`     | Every match and tie played: the champion                                       |

Each sample has its own `now`: the page's clock stops at that moment while it is shown, so a
scenario looks the same whatever day you open it. The tests check every sample like the real
data file, at its own `now`, and that each still shows what its description says. Samples never
reach the production build: only `src/data/tournament.ts` does.

To add one, write a file in `src/data/samples/` exporting a `sample` (see `sample.ts`) and list
it in `src/data/samples/index.ts`.

## The draw

```bash
pnpm --filter @xesmona/tournament schedule --seed 2027 --rounds 7 --from 2027-01-11 --time 20:00 --days mon,tue,thu,fri
```

It shuffles the players of the data file with the seed, takes the first rounds of a round-robin
(every player home 3 or 4 times over 7 rounds) and proposes a start time per round on the given
weekdays, in Europe/Madrid. Paste the printed `rounds` and `matches` into the data file, with the
comment that records the options. The same options give the same draw. Without `--from`, rounds
have no date yet. Rounds have no game either unless you pass `--games four,walls,…`, which is
cycled over the rounds.

Once published, **the pairings and home players don't change**; dates and games do (below).

## Editing the data file

Game ids are the commands: `four`, `walls`, `wallsrace`, `boxes`, `fleet` (with a competitive
mode, for every league and knockout match), and `three`, `rps` (tiebreak games only). Start times
are written with their offset: `2027-01-11T20:00:00+01:00` in winter, `+02:00` in summer.

**A result.** On the match: `result: 'home'`, `'away'` or `'draw'`, and the link to the game's
message in the group ("Copy link" in Telegram):

```ts
{ id: 'r1m1', round: 1, home: 'kira', away: 'carla', result: 'home', link: 'https://t.me/c/1234567890/101' },
```

**A forfeit,** after the 24-hour window: `result: { noShow: 'home' }` (home didn't show up: away
wins), `{ noShow: 'away' }`, or `{ noShow: 'both' }` (a loss for both, 0 points each).

**Move a whole round:** change the round's `start`. Every match of the round moves with it, and
so do their deadlines.

**Move one match:** add `start` to the match; it replaces the round's for that match only.

```ts
{ id: 'r2m6', round: 2, home: 'fede', away: 'dani', start: '2026-12-10T12:00:00+01:00' },
```

**A round without a date yet:** leave out its `start`; the page shows "date to be confirmed".

**Set or change a round's game:** add or edit `game` on a round that hasn't started. A round
without one shows "game to be announced"; it must have one before it starts, and `pnpm check`
fails if a round has started, or has a result, without a game. Knockout stages work the same
way, with `game` in `knockout.stages`.

**A tiebreak.** When points, head-to-head, the opponents' points and wins leave players level
(the page shows a shared place), the organiser sets their order after a tiebreak game, best
first:

```ts
tiebreaks: [['ines', 'leo']],
```

**More rounds:** run the draw again with the same seed and a larger `--rounds`; rounds 1 to 7 come
out the same, so paste only the new rounds and matches.

**Knockouts.** Who plays whom is computed from the table. Each stage has its game and start time
(both optional until it starts) in `knockout.stages`; a tie may have its own `start`. Record
each game from the tie's point of view (home is the better-placed player and moves first; after
a draw the other player moves first in the replay):

```ts
ties: {
  qf1: { games: [{ result: 'draw', link: 'https://t.me/c/…/201' }, { result: 'away', link: 'https://t.me/c/…/202' }] },
  qf2: { noShow: 'away' },
},
```

A tie whose deadline passes without a winner goes to the better-placed player on its own.

## Publishing

Each change is a commit to `main` and a deploy: run `pnpm check` (it also validates the data
file), commit, and push. Git keeps the history of every result.
