# ADR 0023: Choosing a formation in Cap Football

- Status: proposed (2026-12-14); built and switched on in
  [part 4](../plans/cap-football-formations-part-4.md) on `feature/caps-formations`; now in
  production. Accepted once the play tests on phones pass.
- Builds on: ADR 0005 (play vs bot), ADR 0009 (Mini App sessions and Realtime), ADR 0014
  (simultaneous, hidden moves), ADR 0016 (per-seat views), ADR 0018 (turn notifications),
  ADR 0019 (competitive mode), ADR 0022 (deterministic physics)
- Measurements: [Cap Football results](../spikes/cap-football-results.md#formations)
- Plans: [part 1, the engine](../plans/cap-football-formations.md);
  [part 2, public state per save](../plans/cap-football-formations-part-2.md);
  [part 3, the setup screen](../plans/cap-football-formations-part-3.md)

## Context

Every [Cap Football](../games/cap-football.md) match starts from the same F3 formation (1–2–2), with
±12 units of variation. Players asked for a choice before the match, as in Sink the Fleet, where
each player places their fleet before firing starts.

An external simulation run on 2026-12-14 used physics and bot code identical to the repo's. It
compared 58 candidate layouts and found four formations that balance against each other. It
also showed that F3 itself is weak against formations with a centre forward: 59 direct goals
from kick-off in 3,971 kick-offs, against none for a narrower 1–2–2. The same data shows that
the narrower 1–2–2 concedes more goals on the reply to a kick-off when it meets itself: 21–25%,
against 15% for F3. A local search the same day retuned that 1–2–2 with deeper defenders and
wings, which brought its mirror match down to 1–5% with still no direct goals. See
[the measurements](../spikes/cap-football-results.md#formations).

Two properties of the game make the choice harder than in Sink the Fleet:

- **A visible choice can be countered.** A player who sees the other's formation before
  choosing can pick the one that beats it. The choices must stay hidden until both are in.
- **Cap Football's state is public.** Realtime broadcasts carry it
  (`game_state_is_public`, ADR 0016), and the Mini App predicts and animates the player's own
  shot at once from that state (ADR 0022). Games with `viewFor` lose both: their broadcasts carry
  no state and their moves are not predicted.

## Decision

1. **Four formations.** Coordinates are for seat 0, which defends the bottom goal; seat 1 gets
   the same layout turned round. The keeper is fixed. Pieces in pairs mirror each other across
   x = 300, and central pieces stay on x = 300.

   | Id          | Name      | Shape   | Keeper     | Pieces 1–4                                     |
   | ----------- | --------- | ------- | ---------- | ---------------------------------------------- |
   | `balanced`  | Balanced  | 1–2–2   | (300, 928) | (250, 845), (350, 845), (165, 650), (435, 650) |
   | `attacking` | Attacking | 1–1–3   | (300, 928) | (300, 815), (195, 665), (405, 665), (300, 665) |
   | `defensive` | Defensive | 1–3–1   | (300, 928) | (300, 795), (150, 795), (450, 795), (300, 700) |
   | `diamond`   | Diamond   | 1–1–2–1 | (300, 928) | (300, 820), (135, 720), (465, 720), (300, 650) |

   Balanced replaces F3, which goes. Its two defenders stand in front of the keeper and its two
   forwards in front of them. It meets the criteria in point 8 and is the default, though it is
   the weakest of the four: 44–48 points per 100 games against each of the others.

   **Revised 2026-12-31.** Until then Balanced had its defenders at (220, 880) and (380, 880),
   beside the keeper, and its forwards at (175, 660) and (425, 660). The three deep caps covered
   the whole goal mouth, so players saw it as the most defensive formation, and with the current
   physics it scored 41.5 against Diamond, under the 42 of point 8
   ([measurements](../spikes/cap-football-results.md#balanced-with-its-defenders-further-forward)).

2. **The variation stays ±12 and is drawn as today.** Four offsets per restart from the saved
   Park–Miller generator (ADR 0022), shared by both teams. The first two move the left piece of
   the outer pair (its partner mirrors it). In Balanced the last two move the left defender in
   x and y. In the other three they move the central back and the central forward in y only,
   so central pieces stay on the centre line. Every formation keeps at least 71 units between
   cap centres for every offset, more than the 64 of two touching caps.

3. **A setup phase in the engine.** Each round starts with both formations unchosen. A move is
   now either a shot or `{ formation: id }`:
   - Either seat may choose while its formation is unchosen, in any order. It is a
     `simultaneous` move (ADR 0014): a save that loses the version race is retried.
   - `awaiting` names every seat still to choose (ADR 0018), and `turn` is informational
     until both have chosen, as in Sink the Fleet.
   - When the second formation arrives, the engine places the pieces from both formations and
     the seed drawn when the round was created. The starting seat then takes the first
     kick-off. No randomness enters `applyMove`.
   - After a goal, each team goes back to its own formation.
   - `applyMove` refuses a shot before both have chosen, a second formation from the same seat
     and an unknown formation. The formation can't change during the round.

4. **Hidden until both have chosen.** The engine gains `viewFor`: during setup a seat sees its
   own formation and whether the opponent has chosen, never which formation. Spectators see
   only who has chosen. Once both have chosen, **the view is the state**, unchanged: both
   formations are revealed on the pitch at the first kick-off.

5. **Public again after setup.** `GameEngine` gains an optional `isPublic(state)`: true when
   every seat's view is the whole state. Its use:
   - The server stores the result with each save in a new column, `games.state_public`, false
     by default.
   - The Realtime trigger sends `state` when the type is in `game_state_is_public` or the row's
     `state_public` is true. `caps` leaves that list, since it now has a `viewFor`.
   - In the Mini App, `useGame` treats a snapshot as hidden only when the engine has `viewFor`
     and `isPublic` of the snapshot's state is false. A Cap Football view during setup is not
     public, so the formation move waits for the server. After setup, broadcasts carry the
     state again and the player's own shot is predicted and animated at once, as today.

   Engines without `isPublic` behave as before: Sink the Fleet stays hidden throughout.

   Built in part 2: `statePublic(engine, state)` in `packages/games`, a required field of every
   save in `games/store.ts`, `p_state_public` on the five functions that write `state`, and
   `isHidden` in the Mini App's `games/status.ts`. `caps` left the list, and a data migration
   marked its existing rows public.

6. **In the Mini App.**
   - The setup screen shows four cards, each a to-scale drawing of the formation with the real
     pitch and caps, in the player's colour, with its name, shape and one line about its
     strengths.
   - One card is preselected: the player's last choice, remembered on the device, or the
     default for a first match. Confirming is a single tap.
   - After confirming, the screen shows "Waiting for Ben…" until the opponent chooses.
   - The cards form a radio group with labels, for screen readers.
   - A rematch starts a new round with a new setup, so a player can change formation between
     matches without leaving the Mini App.
   - Until the round's first shot, the footer names the opponent's formation ("Ben plays
     Diamond", or "vs Diamond · 47% max power" for the player who kicks off).

   Built in part 3: `caps/Setup.tsx`, with the card texts and the last choice in
   `caps/formations.ts` (`localStorage`, key `xesmona.caps.formation`). The choice is
   remembered once the player's own view shows it confirmed, so a refused choice isn't. The
   Lab picks each team's formation and shows the setup screen without a server.

7. **Vs bot.** The bot chooses at random, with the server's random source and never from the
   human's choice. As in Sink the Fleet, the human's formation and the bot's reply are one
   save (ADR 0005), so the match starts at once. The human still takes every kick-off.

8. **Criteria before release.** Run bot against bot at the same level, Easy, Normal and Hard,
   with both kick-off orders:
   - **Every formation and matchup:**
     - The stress scan of kick-offs at the 470 limit finds no direct goal. The scan covers
       every cap and many directions, plus a dense sweep of straight central shots. It also
       reports the deepest rest position of the ball and flags any change. Against Balanced the
       ball already stops 2–3 units in front of the line.
     - Each matchup, averaged over both kick-off orders, scores 42–58 points per 100 games,
       with at least 360 games per matchup.
   - **The default formation,** whose mirror match is the most common: in that match, at most
     15% of kick-offs conceded on the reply at each level (F3's figure in Normal) and 45–55
     points for the side that kicks off, over at least 1,200 games.
   - **Default: Balanced** (as first adopted; for the revised one see the measurements in point
     1). Over 1,800 mirror games it concedes on 1–5% of replies, and the side
     that kicks off scores 50 points at every level. Its matchups score 44.3–46.1 points over
     all levels, with 0 direct goals. Diamond was the fallback had it failed.
   - **Tests:** the stress scan and the balance series become tests behind `CAPS_BALANCE=1`, as
     `balance.test.ts` is today. CI runs a small fixed sample of each.
   - **People:** a few matches per formation on phones before release, since bots don't play
     like friends.

9. **Kick-off power stays at 47%.** At 49% the stress scan finds direct goals again (2 in
   1,200,000 shots). The targeted sweep of straight central shots finds 22 Diamond goals
   against Balanced. At 45% replies to the kick-off score more often.
   **Revised 2026-12-24: 46%.** A goal now counts when the ball's centre crosses the line
   (ADR 0022), and at 47% a few straight central kick-offs against Balanced did.

## Alternatives considered

- **A saved preference instead of a setup phase.** Each player's formation would be read when
  the match starts: no hidden state and no setup. Rejected: players want to choose per match,
  in a lobby, after seeing who they play.
- **Choices held by the server outside `state`** (a column the engine never sees, with its own
  endpoint) until both are in. It keeps Cap Football public with no change to `GameEngine`. But
  it splits the rules between the engine and the server. It also can't reuse what the setup
  phase gets for free: `simultaneous`, `awaiting` for turn notices, the bot's reply in the same
  save, and ADR 0019's setup lobby for competitive mode.
- **Cap Football hidden for the whole match** (`viewFor` with no `isPublic`). Simplest in the
  server, but every shot would need an extra request, and the player's own shot would wait for
  the server before moving. That gives up the main feel of the game for a secret that lasts
  only the setup.
- **Commit and reveal** (each client sends a hash first, then the formation). It needs a second
  step from each client and handling for a player who never reveals. The server already keeps
  secrets (ADR 0016).
- **Choosing in turn, with the first choice visible.** It allows counter-picking.
- **Free placement of the caps,** as in Sink the Fleet. Three caps side by side almost close the
  200-unit goal mouth, so the best placement would be degenerate. Formations keep the layouts
  tested and balanced.

## Consequences

- `GameEngine` gains `isPublic`, `games` gains `state_public`, the Realtime trigger reads it,
  and `useGame` decides per snapshot whether to predict. Engines without `isPublic` are
  unchanged.
- `realtime.db.test.ts` keeps its rule (the list holds the engines without `viewFor`). A new
  test checks that a Cap Football save carries the state only after setup.
- Cap Football's state gains the formations, the starting seat and a setup phase. F3 was to
  stay in the code until matches started before formations had ended; since Cap Football was
  never released before them, none exists, and part 4 removed F3 before the release.
- `golden.json` doesn't change: its reference board is frozen apart from match formations.
  The kick-off tests and the F3 measurements are replaced by the formation tests in point 8.
- Competitive mode (ADR 0019) needs nothing extra: the initial state waits on both seats, so
  the setup is its lobby, with the 2-minute deadline and no clock until both have chosen.
- The chat message gets one line during the setup ("Both players choose a formation, then
  first to 2 goals · 60 shots max"), never saying who chose what. Turn notices name the seats
  still to choose and ask them to "choose your formation(s)", as Sink the Fleet asks to place
  the fleets.
- The server sends the Mini App's HTML with `Cache-Control: no-cache` (and the hashed assets
  as immutable), so a phone loads the build that can show the setup as soon as it is deployed.
  A Mini App left open across the deploy shows the new setup only once reopened.
