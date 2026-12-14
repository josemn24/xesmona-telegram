# ADR 0021: A friends' tournament on a public, hand-edited site

- Status: accepted (2026-12-10); site built with sample data and merged to `main`, served at
  `/apps/tournament/`; real players, draw and launch still to do
- Builds on: ADR 0001 (monorepo), ADR 0003 (Vite for Mini Apps), ADR 0019 (competitive mode)
- Plan: [plans/friends-tournament.md](../plans/friends-tournament.md)

## Context

A group of about 16 friends wants to hold a tournament with the games bot, in one Telegram group:
a league phase followed by knockouts. Everyone should be able to follow the standings, the
fixtures and the bracket on a page, without asking the organiser.

This is a one-off for one group, organised by the project's owner. We don't know yet which
format works for friends, so we don't want to build tournaments into the bot: no commands, no
tables in the database, nothing in the Telegram logic. If it works, a later decision can bring
tournaments into the bot.

## Decision

### 1. Format

- **One league table, then knockouts** (like the Champions League's league phase), rather than
  groups of four: nobody is out after three matches, the draw matters less, and one table is
  easier to follow.
- **16 players, 7 rounds** (may change). Each player meets 7 of the other 15.
- **Fixed pairings, drawn at the start**, from the first N rounds of a round-robin made with
  the circle method. Who meets whom in each round, and who is home, is known from day one and
  never changes; more rounds can be added later without changing the ones already played. The
  Swiss system (pairing by points each round) is fairer but needs pairing after every round,
  which is too much by hand. **Dates are not fixed:** the draw comes with a first proposal of
  dates that the organiser may change during the tournament (section 2).
- **One game per match.** Each match has a **home player** who sends the game's command in the
  group, and so moves first (seat 0 starts, `startingSeat`). The schedule balances home matches:
  3 or 4 per player over 7 rounds.
- **The game of each round** is chosen by the organiser, the same for every match of that
  round. Like dates, it needn't be known at the draw: it may be set or changed at any point
  before the round starts, and a round without one shows "game to be announced". It must be
  set before the round starts: the home player needs it to send the command. The same goes for
  each knockout stage. League and knockout matches use the five Mini App games, the ones with a
  competitive mode: Four in a row, Walls, Wall Race, Dots and boxes and Sink the Fleet.
- **Competitive** (ADR 0019): the home player sends the command in the group and taps
  "⏱ Competitive" before the opponent joins. A loss on time is an ordinary loss; a cancelled
  lobby doesn't count, and the invitation is sent again.
- **Tic-tac-toe and rock paper scissors** have no competitive mode. They may be used, played
  casual, for special cases such as a tiebreak game; when exactly is still to decide.
- **Points:** 3 for a win, 1 for a draw, 0 for a loss.
- **Tiebreakers in the league,** in order: points, head-to-head (when they met), the sum of the
  opponents' points (Buchholz), wins, then a tiebreak game set by the organiser.
- **Knockouts:** the top 8 go to quarter-finals (1st v 8th, 2nd v 7th, 3rd v 6th, 4th v 5th),
  then semi-finals (winner of 1v8 v winner of 4v5, and 2v7 v 3v6) and the final. **One game per
  match; the better-placed player is home and moves first.** A draw is replayed with the other
  player moving first, until there is a winner; if the deadline passes without one, the
  better-placed player goes through. Best of three was considered and left out: one game is
  quicker and easier to fit in 24 hours.

### 2. Deadlines

- Every match has a **start time** and a **24-hour window** from it to be played. The window
  always counts from the current start time: moving a match moves its deadline.
- **Each round has a start time,** shared by its matches; a single match may have its own, which
  replaces the round's. Moving a round is one change, and moving one match doesn't touch the
  others.
- **Dates are a proposal that can change.** The draw comes with first dates (about 4 or 5 rounds
  a week, so the league takes under two weeks), and the organiser may change the start time of
  any round or match that hasn't been played, at any point of the tournament. A round may also
  have no date yet, shown as "date to be confirmed". Start times are written in the data file,
  not computed from a fixed rule on every build.
- Times are stored with their offset and shown in Europe/Madrid.
- **A match not played in its window** is decided by the organiser:
  - if one player didn't show up, they lose;
  - if neither did, it counts as a loss for both (0 points each);
  - or the match is moved to a new start time.

### 3. The site

- **A separate app,** `apps/tournament`: a read-only React and Vite site. The same server serves
  it at `/apps/tournament/`, so there is no new deploy.
- **Public, read-only:** anyone with the link sees it, nobody can edit it through it. It is
  marked `noindex` so search engines leave it out.
- **The data is a typed file in the repository,** edited by hand by the organiser: the players,
  the rounds with their game and start time, the schedule with home players (and a start time
  for a match that was moved), and the results.
  Each change is a commit and a deploy, and git keeps the history. There is no backend, no
  database and no login: only whoever can commit can change it.
- **Only results are entered.** The standings, the tiebreakers, the qualified players and the
  bracket are computed from them by pure functions with tests, so the table can't be added up
  wrong.
- **Each player has a short, fixed id** (`ada`) and a display name, the one they show in
  Telegram, copied by hand. Results refer to ids, so a new name is a one-line change.
- **Links to the games:** a result may carry the link to its message in the group (Telegram's
  "Copy link", `t.me/c/…`), which opens for the group's members.
- **What it shows:** the table with qualification marked, the rounds with their game, fixtures,
  results and deadlines, the bracket, and the latest results.
- **In Spanish,** the language of the group: the page's texts and dates (`es-ES`). It is a web
  page, not a Mini App, so it gets no `language_code` and is written in one language. Game names
  stay as the bot shows them ("Four in a row"), so players recognise them in the group. The bot
  and the Mini Apps stay in English; code, comments and docs too.

## Consequences

- Nothing in the bot, the database or the Telegram logic changes. The tournament can't break the
  games, and the games don't depend on it.
- Each result needs a commit and a deploy. With about 63 matches (56 league + 7 knockout),
  updated once or twice a day, that is acceptable. If it becomes a burden, the data can move to
  the database and be edited from the admin panel (ADR 0020).
- The page is public: the players' Telegram names are visible to anyone with the link, and are in
  git. The players are asked before the site goes live.
- Results are copied by hand from the group, so a typo is possible; the message links let anyone
  check.
- Not in this decision: tournaments created from Telegram, sign-up buttons, matches linked to
  games, automatic results, and opening a finished game from the page in the Mini App (it may
  not show a game to someone who didn't play it, ADR 0016).

## Alternatives considered

- **Groups of four, then knockouts** (World Cup): more drama, but three matches can eliminate a
  player and the draw weighs more.
- **The Swiss system:** fairer pairings, but each round has to be paired by hand after the
  previous one.
- **Tournaments in the bot** (commands, tables, automatic results): the right end state if this
  works, but too much for one group before we know the format.
- **Data in Supabase, edited from a page:** needs a backend, a login and an editor for the same
  result as a file in git.
