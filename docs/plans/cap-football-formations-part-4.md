# Plan: Cap Football formations, part 4 (switching the setup on)

Status: A–C and E built on `feature/caps-formations` (2026-12-14/15), after
[the engine](cap-football-formations.md), [public state per save](cap-football-formations-part-2.md)
and [the setup screen](cap-football-formations-part-3.md). `pnpm check` passes with the
database tests against the local Supabase. E came before the release: see "Results". Next: the
release and the play tests (D).

## Context

Everything for [ADR 0023](../adr/0023-cap-football-formations.md) is in place but off:
`caps.initialState` still starts every round with F3 for both teams and no setup. Part 4 turns
it on, tells the chat about it, checks it on phones and, once no F3 match is left, removes F3.

What switching on changes, from a survey of the code that reads Cap Football states:

| Where                                     | What changes                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------- |
| `caps.initialState`                       | Every new round, rematch and vs-bot start opens in the setup                       |
| `games/invitations.ts`                    | Nothing: it stores `statePublic` (false for a setup state) since part 2            |
| Vs bot (`turns.ts`)                       | Nothing: the human chooses first and the bot's choice rides in the same save       |
| Turn notices (ADR 0018)                   | `awaiting` names both seats in the setup; the phrase says "choose your formation"  |
| The chat message (`caps/game.ts`)         | One line during the setup                                                          |
| Competitive mode (ADR 0019)               | Nothing yet: Cap Football has no time control (`lobbyKind(caps)` would be `setup`) |
| Tests that start from `caps.initialState` | Start from a placed round, or play the setup first                                 |

## How the work is delivered

- On `feature/caps-formations`, one commit per step, each passing `pnpm check` with the
  database tests against the local Supabase. Steps A–C ship with parts 1–3.
- Cap Football isn't on `main` yet: `feature/caps-formations` is built on top of
  `cap-football-bigger-pitch`. The pull request goes against `main` once that branch is
  merged, or against `cap-football-bigger-pitch` before then.
- Step E is a later, separate change, at least 7 days after the release.

```
A  Switch the setup on                  (caps/index.ts, bot-games caps, tests)    —
B  Fresh Mini App after a deploy        (apps/server static files)                —
C  Docs for the release                 (ADR 0023, game page, results)            needs A
D  Release and play tests               (deploy, phones)                          needs A–C, the user
E  Remove F3                            (engine, tests, docs)                     ≥ 7 days after D
```

## A. Switch the setup on

`packages/games/src/caps/index.ts`:

- `caps.initialState: (starting, tuning?, seed?) => initialState(starting, tuning, seed, true)`.
  The comment says rounds open in the formation setup (ADR 0023).
- Nothing else in the engine changes: views, `isPublic`, `awaiting`, the bot and the legacy F3
  fallback are already there.

`apps/bot-games/src/caps/game.ts`:

- `noticePhrase: (state, seats) => isSetup(state) ? 'choose your formation' + (plural) :
undefined`, as Sink the Fleet does, so a group reminder during the setup doesn't say "it's
  your turn".
- `gameText` during the setup: "Both players choose a formation, then first to 2 goals · 60
  shots max" instead of the shooting line. The chat never shows which formation anyone chose.

Tests to update (each starts from `caps.initialState` and expects a placed round today):

| Test                                          | Change                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| `packages/games/.../caps/setup.test.ts`       | The "switch" test now expects the setup from `caps.initialState`             |
| `packages/games/.../caps/view.test.ts`        | `isPublic(caps.initialState(0))` is false now                                |
| `apps/bot-games/src/caps/game.test.ts`        | Rounds placed with the module's `initialState(…, setup = false)`             |
| `apps/bot-games/src/caps/balance.test.ts`     | The difficulty series keeps F3 explicitly (see E), so its numbers still hold |
| `apps/bot-games/src/api/api.db.test.ts`       | The shot test starts from a placed round                                     |
| `apps/bot-games/src/caps/handlers.db.test.ts` | Plays the setup through the API before shooting (below)                      |

New and changed tests:

- **Handlers** (`handlers.db.test.ts`), through the real command, callbacks and API:
  - a group invitation joined by Ben opens in the setup with `state_public` false; both choose
    through the API (either order), and the second choice places the pieces and makes the row
    public; then the existing shots and the rematch, which opens a new setup;
  - vs bot from each source: the human's choice and the bot's reply are one save, the human
    kicks off, and the stored moves are the two formations;
  - a shot during the setup is refused with `not_ready`.
- **Notices**: `noticePhrase` names the formation for one seat and both, and is undefined
  after the setup. A notices db test checks a two-player setup waits on both seats.
- **Chat text**: the setup line, and the usual text once the pieces are placed.

## B. A fresh Mini App after a deploy

The server serves the Mini App with `serveStatic` and no `Cache-Control`. The assets are
content-hashed, but `index.html` may be cached by a phone's webview, and an old bundle can't
show the setup: it would draw an empty pitch and every shot would be refused with `not_ready`.

- Check the headers the server sends for `index.html` and the assets today.
- If `index.html` can be cached, serve it with `Cache-Control: no-cache`, and the hashed assets
  with a long `immutable` cache. A test in `apps/server` checks both headers.
- An already open Mini App keeps its old bundle until reopened. A setup reaching an old
  client is a short window after the deploy, and recovers by reopening; step D's notes say so.

## C. Docs for the release

- ADR 0023: built and switched on; status "accepted" once step D's play tests pass.
- `docs/games/cap-football.md`: formations are how every round starts; the rules section and
  the chat text; F3 only for matches started before the switch.
- `docs/games/README.md`, if it lists features per game.
- This plan's status.

## D. Release and play tests

Needs the user: deploying and playing on phones.

Deployment order (parts 2–4 together):

1. Apply the migrations: part 2's `state_public` column and functions, and Cap Football off
   `game_state_is_public`, with its data migration.
2. Deploy the server, which serves the new Mini App, straight after. Between 1 and 2 Cap Football
   broadcasts go without state and clients fetch instead (part 2's plan, "Deployment").

Play tests on phones (ADR 0023, point 8: "a few matches per formation"):

- Two players in a group, each formation at least once, including the Balanced mirror and
  Attacking against Defensive (the matchup the bots scored 44.2, part 1's results).
- Vs bot at each level, a few rounds, rematches included.
- The setup itself: the cards on a small phone, the waiting line, the reveal at the kick-off,
  the last choice preselected in the next round, a group reminder while someone hasn't chosen.

Record the results in `docs/spikes/cap-football-results.md`, with anything that felt unfair.
If a formation is clearly too strong or weak in people's hands, retune it as in the Balanced
retune and run `CAPS_BALANCE=1` again before changing coordinates.

## E. Remove F3

Planned for at least 7 days after the release, so idle F3 matches could expire (ADR 0010). Done
before it instead: Cap Football had never been released, so no F3 match exists.

- Engine: `'f3'` leaves `Layout` and `FORMATIONS`, `normalise` and its legacy test go, and
  `kickoff()` goes. `initialState(…, setup = false)`, used by tests and the old difficulty
  series, places Balanced for both teams.
- Tests: the kick-off and aim tests that use `kickoff()` move to Balanced. The physics
  reference board (`fixtures.ts`, `golden.json`) stays: it is frozen apart from formations
  (ADR 0022).
- The difficulty series (`balance.test.ts`) runs on the Balanced mirror: rerun
  `CAPS_BALANCE=1` and record the new numbers against the 65–80 targets.
- Docs: ADR 0023's consequences, the game page's "The pitch", and part 1's plan.

## Not in this part

- A time control for Cap Football (ADR 0019): when it comes, its setup is the lobby with no
  extra work, as ADR 0023 says.
- A rematch button inside the Mini App.
- Formation statistics in the admin metrics.

## Results

- **A.** `caps.initialState` opens every round in the setup. Tests that only shoot start from
  `initialState(…)` without the setup (a placed F3 round), the difficulty series included, so
  its numbers still hold until E. The handler tests play the setup through the API: the row
  stays private until both have chosen, Ada's view hides Ben's choice, a shot or `'f3'` during
  the setup gets 422, and the rematch opens a new setup. A notices test checks the reminder
  asks both players to choose their formations.
- **A, a change from the plan.** Two simultaneous requests with the same formation give 200
  and 422, not 409. A formation is a simultaneous move (ADR 0014): the lost race is retried on
  the saved game, where that seat has already chosen, so it is refused. Nothing is saved twice.
- **B.** Static files went out with `Last-Modified` and no `Cache-Control`, so a webview could
  cache `index.html` heuristically. `apps/server/src/static.ts` now sends `no-cache` for HTML,
  the SPA fallback included (even for a missing asset), and
  `public, max-age=31536000, immutable` for files under `assets/`. Checked by
  `static.test.ts` and with `curl` against the running server.

- **E.** `'f3'`, `Layout`, `normalise()` and `kickoff()` are gone; a round without setup places
  the Balanced mirror. Tests that used F3 moved to Balanced, except the bot's hand-built scenes
  in `ai.test.ts`: they place only some pieces, so their former board is pinned to keep testing
  the same shots. `'f3'` is still refused, now as an unknown id. The difficulty series on the
  Balanced mirror meets every target (73.67, 71.50, 77.25, 72.25; Hard vs Easy 91.50 and 91.33),
  recorded in the [results](../spikes/cap-football-results.md#difficulty-balance).

## Done when

- [x] A–C committed, and `pnpm check` passes.
- [ ] The pull request is open.
- [ ] Deployed in order, and the play tests in D recorded.
- [ ] ADR 0023 accepted.
- [x] F3 removed (E), before the release, since no F3 match exists.
