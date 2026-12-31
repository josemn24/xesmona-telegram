# Plan: friends' tournament site

How to build the public, hand-edited tournament site decided in
[ADR 0021](../adr/0021-friends-tournament-site.md): 12, 14, 16 or 18 friends, a 6-round league with one table,
then single-game knockouts for the top 8, followed on a read-only page.

**Revised 2026-12-23** (ADR 0021): the number of players, 6 rounds instead of 7, and league matches
playable until the league closes, with 24 hours only as a recommendation, and Cap Football as the sixth game. The site's rules,
checks and texts follow the new format; the phases below describe the first build, so where they
say 16 players, 7 rounds or a 24-hour deadline for league matches, the ADR is what holds.

**Revised 2026-12-31** (ADR 0021), after a poll in the group: players level on points share their
place, and a play-off decides the last places in the top 8. This replaces every tiebreaker below.

Status: phases A to D built on `feature/friends-tournament` (2026-12-10), with sample data.
Merged and served at `/apps/tournament/`; the tournament started on 2026-12-27 with 12 players. Decided: one game per knockout match, the organiser picks each round's game among
the six Mini App games, pairings fixed by the draw, dates proposed with the draw (about 4 or 5
rounds a week) and changeable by hand during the tournament, and games optional until a round or
stage starts. Decided 2026-12-23: the last tiebreak is
rock paper scissors, as a mini-league between three or more. 12 players signed up and agreed to appear (2026-12-27); they are in the
data file. Drawn that day; rounds on 27, 28, 29 and 30 December and 1 and 2 January, all at 21:00, and the quarter-finals planned for 4 January. Still to do: the games and the launch.

## Principles

- **Nothing in the bot.** Every change lives in `apps/tournament` and in the server's list of
  static sites; no database, no API, no Telegram logic.
- **Results in, everything else computed.** The data file holds only facts (players, schedule,
  results, the organiser's decisions); standings and bracket come from pure functions.
- **Pairings fixed, dates editable.** The draw fixes who meets whom and who is home; start times
  are a proposal the organiser changes in the data file whenever needed.
- **Small PRs** into `feature/friends-tournament`, merged to `main` before the first round.

## Phases

```
A  Rules: schedule, standings, bracket          (apps/tournament/src/rules)
B  Data file and schedule script                (apps/tournament/src/data)    needs A
C  The site                                     (apps/tournament)             needs A, B
D  Serving and deploy                           (server, Dockerfile)          needs C
E  Draw, players' OK and launch                                               needs D
```

### A. Rules

Pure TypeScript in `apps/tournament/src/rules/`, with no React and no dates read from the clock
(the current time is a parameter), tested with Vitest.

- **Types:** `Player { id, name }`, `Round { number, game?, start? }` (one of the six Mini App
  game types; a tiebreak game may be any of the bot's 8), `Match { id, round, home, away,
start?, result? }`, and for knockouts `Tie { id, stage, home, away, start?, games[] }`. A
  result is `home | away | draw`, or a forfeit decided by the organiser: `home` or `away` didn't
  show up, or `both`. Each played game may carry the link to its message in the group.
- **Start times:** `startOf(match, round)` is the match's own `start` if it has one (a moved
  match), else its round's; with neither, the match has no date yet. The deadline is always
  24 hours after that start, so moving a round or a match moves its deadline.
- **Schedule:** `roundRobin(playerIds, rounds)` with the circle method, taking the first
  `rounds` rounds. Home and away alternate so that, over 7 rounds, every player is home 3 or 4
  times; adding rounds 8 and 9 doesn't change rounds 1 to 7.
- **Standings:** played, won, drawn, lost, points (3/1/0) and the sum of the opponents' points.
  A forfeit by one player is a win for the other; `both` is a loss for both. Matches without a
  result don't count.
- **Tiebreakers,** in order: points; the points in the matches between the tied players (a
  mini-table when three or more are tied, used only if they all met); the sum of the opponents'
  points; wins; then the organiser's order from the data file, set after a playoff game. Ties
  still unresolved are shown as shared places.
- **Bracket:** once every league match has a result, the top 8 are seeded 1v8, 4v5, 2v7, 3v6;
  winners of 1v8 and 4v5 meet, and so do 2v7 and 3v6. Before that, the bracket shows the
  provisional top 8 and says so. A tie's winner is the player who won one of its games; after
  draws the next game has the other player moving first; if the deadline passes without a
  winner, the better-placed player goes through.
- **Status of a match** at a given time: no date yet, upcoming, open (with hours left), past its
  deadline without a result, or played.
- **Tests:** the schedule (16 players, 7 rounds: 8 matches per round, nobody twice in a round, no
  pair twice, home 3 or 4 times each, rounds 1–7 unchanged with 9 rounds); standings with wins,
  draws and every kind of forfeit; each tiebreaker on its own, a three-way tie, and the
  organiser's order; the bracket before and after the league ends; a tie with replays; the
  start time from the round, from the match, and missing; the deadline cases, including a match
  moved after its first deadline passed.

**Done when:** `pnpm --filter @xesmona/tournament test` passes.

### B. Data file and schedule script

- `apps/tournament/src/data/tournament.ts`: a typed object with the name, the time zone
  (`Europe/Madrid`), the players, the rounds with their game and start time, the schedule with
  home players (and a start time for a moved match), the results, the knockout ties and the
  tiebreak order. A type check rejects unknown player ids, games and stages.
- A `schedule` script (`pnpm --filter @xesmona/tournament schedule`) shuffles the players with a
  seed and prints the schedule to paste into the data file, with the seed in a comment so the
  draw can be repeated. Given a first date and the rounds per week, it also proposes a start
  time for each round. The schedule is committed, not computed on every build, so a change to
  the code can't move a match; from then on the pairings stay as drawn and the dates are edited
  by hand.
- A validation test over the real data file: every id exists, every match is in the schedule,
  no result in the future and none on a match without a start time, no round or knockout stage
  started (or with a result) without a game, links are `https://t.me/` links.
- Sample scenarios in `src/data/samples/` (before the start, mid-league, quarter-finals,
  finished), each with its own frozen `now`, picked with `?sample=<id>` in development only,
  validated like the real file and kept out of the production build.
- `apps/tournament/README.md`: how to add a result and a forfeit, move a whole round, move one
  match, leave a round without a date, set or change the game of a round that hasn't started,
  add a tiebreak and more rounds, and how to publish (commit and deploy).

**Done when:** the data file passes its validation test and the README covers each edit.

### C. The site

Vite, React and Tailwind, like the Mini Apps, with `base: '/apps/tournament/'`; no
`@tma.js/sdk`, since it is a web page.

- **Table:** position, name, played, W/D/L, points and the opponents' points sum, with the top 8
  marked.
- **Rounds:** one section per round with its game ("game to be announced" when it has none),
  each match with the home player first, its
  start time and deadline in Europe/Madrid ("date to be confirmed" when it has none, and a mark
  on a match moved away from its round's time), its status, the result and the link to the
  game. The current round opens by default.
- **Bracket:** quarter-finals, semi-finals and final, provisional until the league ends.
- **Latest results** at the top.
- Works on a phone first. `<meta name="robots" content="noindex">`. No `robots.txt`: crawlers
  read it only at the domain's root, not under `/apps/tournament/`, and a `Disallow` would stop
  them from seeing the `noindex`.
- **Tests:** the formatting of dates, deadlines and statuses.

**Done when:** `pnpm check` passes and the site renders the sample data in the browser.

### D. Serving and deploy

- `apps/server/src/index.ts`: `tournament: '../../tournament/dist'` in the list of static apps.
- `Dockerfile`: build `@xesmona/tournament` and copy its `dist`, like `miniapp-games`.
- `docs/deploy.md`: the site's URL and that it is updated with a commit to `main`.

**Done when:** the Docker image serves `/apps/tournament/` and `pnpm check` passes.

### E. Draw, players' OK and launch

- Invite the players with the [invitation video](../tournament/video/README.md) and its message.
- Ask the players in the group whether their names may appear on a public page.
- Fill in the real players, run the draw, choose the game of at least the first round and review
  the proposed dates, commit and deploy. Dates and games are set later as the tournament goes.
- Share the link in the group, with the rules in short: how to start a match (the home player
  sends the command and taps ⏱ Competitive), the recommended 24 hours and when the league closes, and how forfeits and ties are
  decided.

## Not in this plan

- Tournaments in the bot: commands, sign-up, matches linked to games, automatic results.
- Opening a finished game from the page in the Mini App.
- More than one tournament at a time, and history of past tournaments.
