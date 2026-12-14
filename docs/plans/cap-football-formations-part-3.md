# Plan: Cap Football formations, part 3 (the setup screen)

Status: A–E built on `feature/caps-formations` (2026-12-14), after
[part 1](cap-football-formations.md) and [part 2](cap-football-formations-part-2.md).
`pnpm check` passes, and setup rounds were played in the browser (see "Results"). The setup is
still off until [part 4](cap-football-formations-part-4.md).

## Context

[ADR 0023](../adr/0023-cap-football-formations.md), point 6, describes the screen:

- four cards, each a to-scale drawing of the formation on the real pitch, in the player's
  colour, with its name, shape and one line about its strengths;
- the player's last choice preselected, remembered on the device, or Balanced the first time,
  so confirming is one tap;
- "Waiting for Ben…" until the opponent chooses;
- a radio group with labels, for screen readers;
- a rematch starts a new round with a new setup.

The engine, the server and `useGame` already handle the setup: a formation move waits for the
server, a setup broadcast carries no state and triggers a fetch, and the state is public again
once both have chosen. Part 3 is the Mini App only.

**The setup stays off.** `caps.initialState` still starts rounds without it until part 4, so
no real match reaches this screen yet. Part 3 is checked with the Lab and with local matches
created in a setup state (see "Checks").

| Part | What                                                               | Where                                              |
| ---- | ------------------------------------------------------------------ | -------------------------------------------------- |
| 1    | Formations, setup phase, bot choice, views, balance tests (built)  | `packages/games`, `apps/bot-games` tests           |
| 2    | `state_public`, Realtime trigger, `useGame` per snapshot (built)   | `supabase`, `apps/bot-games`, `apps/miniapp-games` |
| 3    | Setup screen, `CapsView` in the screen, new rounds, Lab (**this**) | `apps/miniapp-games`                               |
| 4    | Switch the setup on, play tests on phones, docs, later remove F3   | all                                                |

### What the screen must handle

- **Your choice.** Before you choose: the four cards and a confirm button. Choosing is local;
  only the confirm sends `{ formation }`.
- **Waiting.** After you confirm: your formation drawn and "Waiting for Ben to choose…". The
  view never says which formation Ben chose, only that he has (`ready`).
- **Vs bot.** The answer to your choice already holds the bot's formation and the pieces, so
  the screen goes straight to your kick-off.
- **Spectators** (`you === null`): "The players are choosing formations · watching".
- **The reveal.** The first pitch of the round shows both formations. The footer names the
  opponent's formation until the first shot: "Ben plays Diamond".
- **New rounds.** A rematch in the chat makes a new round, which reaches the open Mini App by
  broadcast. The screen goes back to the cards, with the last choice preselected. There is no
  rematch button in the Mini App today ("Tap Rematch in the chat"), and part 3 adds none.

## How the work is delivered

- On `feature/caps-formations`, one commit per step, each passing `pnpm check`.
- First commit: this plan.
- The Mini App has only pure tests (no DOM), as today: every rule the screen applies lives in
  a pure function with its own test. The screen itself is checked in the browser.
- User-facing texts in English (CLAUDE.md).

```
A  Shared drawing and formation preview   (caps/Pitch.tsx, caps/FormationPreview.tsx)  —
B  Formation texts and the last choice    (caps/formations.ts)                         —
C  The setup screen                       (caps/Setup.tsx, CapsScreen.tsx, playback)   needs A, B
D  The Lab                                (caps/Lab.tsx)                               needs A, C
E  Checks and docs                        (browser, ADR 0023, plans, game page)        needs C, D
```

## A. Shared drawing and the formation preview

`caps/Pitch.tsx` draws the pitch (`Field`, memoised) and the caps inline. The preview needs the
same look at card size.

- Export the pitch's own pieces so the preview reuses them instead of copying: `Field` and a
  `Cap` component (one cap in a seat's colour, the same gradient and rim as on the pitch). The
  match pitch keeps rendering exactly as today; a screenshot of the Lab before and after
  checks it.
- New `caps/FormationPreview.tsx`: an SVG of the player's own half, to scale, with the keeper
  and four caps of one formation at seat 0's coordinates with zero offsets, in the player's
  colour. Always drawn with the own goal at the bottom, as the player will see their team.
  `aria-hidden`: the card's label describes it.
- The positions come from the engine, not from copies: `previewCaps(id)` in
  `caps/formations.ts` (step B) returns seat 0's team from `layout([id, id])`.

Tests: `previewCaps` gives five positions per formation, all in seat 0's half, matching
ADR 0023's coordinates.

## B. Formation texts and the last choice

New `apps/miniapp-games/src/caps/formations.ts`:

- `FORMATION_TEXT: Record<FormationId, { name; shape; line }>`, in `FORMATION_IDS` order:

  | Id          | Name      | Shape   | Line                                          |
  | ----------- | --------- | ------- | --------------------------------------------- |
  | `balanced`  | Balanced  | 1–2–2   | Two at the back, two up front. Solid default. |
  | `attacking` | Attacking | 1–1–3   | Three forwards to press high.                 |
  | `defensive` | Defensive | 1–3–1   | A wall of three to protect the goal.          |
  | `diamond`   | Diamond   | 1–1–2–1 | Wide wings, one back, one striker.            |

  Final wording is checked against the screen in step E; the names and shapes are the ADR's.

- `lastFormation(storage)`: the stored id if it is one of `FORMATION_IDS`, else
  `DEFAULT_FORMATION`. `rememberFormation(storage, id)` stores it. Key
  `xesmona.caps.formation`, in `localStorage` ("remembered on the device"). Both take the
  storage as an argument and never throw: a webview without storage, or a full one, falls back
  to the default.
- Stored when the player **confirms**, not when they tap a card, so an abandoned choice isn't
  remembered.

Tests: an unknown, missing or `'f3'` value gives Balanced; a stored id comes back; a storage
that throws is treated as empty.

## C. The setup screen

New `caps/Setup.tsx`, used by `CapsScreen` while `isSetup(view)`:

- **Cards.** A `radiogroup` labelled "Choose your formation", with four native radio inputs,
  each labelled by its card: name, shape and line, with the preview. Native radios give arrow
  keys and screen reader names for free. A 2×2 grid on a phone, as in the mockup; the selected
  card has a ring in the player's colour.
- **Confirm.** One button under the grid, "Play Balanced", sending `{ formation }` through
  `useGame`'s `play`. Disabled while sending ("Sending your formation…"). On success,
  `rememberFormation`.
- **Waiting.** Your formation's preview, larger, with "Waiting for Ben to choose…" in the
  status line, from `playerName`.
- **Errors.** The server already retries a choice that lost the version race to the other
  seat's (ADR 0014). Any other refusal shows `useGame`'s notice and leaves the cards as they
  were.

`CapsScreen.tsx`:

- `useGame`'s `View` becomes `CapsView`, and `Snapshot` in `playback.ts` with it.
- `setupPhase(snapshot): 'choose' | 'waiting' | 'watching' | null`, a pure function next to
  the screen: null outside the setup; otherwise from `you`, `formations[you]` and `ready`.
  The screen picks the cards, the waiting view or the spectator line from it, and passes the
  status to `GameShell` as Sink the Fleet does.
- `feedback.inSetup = isSetup`, so nobody gets a "your turn" buzz during the setup. The first
  kick-off after it buzzes as usual (pvp only, as today).
- The footer: no hint and no "shots left" during the setup. Until the round's first shot, the
  hint names the opponent's formation, "Ben plays Diamond". When it is also your kick-off it
  adds the power limit, "Ben plays Diamond · 47% max power", and truncates like today's hints.

`playback.ts`:

- A snapshot in setup has no pieces. The transition to the first kick-off has `shots` 0 on both
  sides and no `last`, so the reducer already opens it without a clip. A test pins that, and
  that a refresh during setup is accepted (the unchanged-board shortcut compares empty piece
  lists).
- A new round arriving in setup opens it (round changed), with no clip. Tested.

Tests (pure):

- `setupPhase` for both seats before and after choosing, a spectator, and outside the setup.
- The footer's hint: none during setup, the opponent's formation at the first kick-off, the
  power hint after.
- The playback cases above.

## D. The Lab

`caps/Lab.tsx` (dev builds only) starts every match in F3 today.

- A formation select per team, Balanced by default. The match starts with the engine's own
  setup: `initialState(0, tuning, seed, true)` and two formation moves through `applyMove`, so
  the Lab places pieces exactly as a real round does.
- A "Setup screen" toggle that shows `Setup` with a local snapshot, without a server: the cards,
  the waiting view and the spectator line. This is the quickest way to iterate on the design
  and the place for screenshots in review.

## E. Checks and docs

Browser checks, with `pnpm dev`:

- **Lab:** every formation pair starts correctly; the setup screen at 375×812 (mobile preset)
  and desktop, light and dark; the four cards fit without scrolling on the mobile preset.
- **Real flow:** two local matches created in a setup state with test users and opened with
  `?devInitData` (as in part 2's check), since the engine object still starts without setup:
  - two players: choose as Ada; post Ben's choice from outside; the screen shows the waiting
    line, then both formations at the kick-off, and "Ben plays …";
  - vs bot: one tap on confirm goes straight to the kick-off with the bot's formation;
  - a new round created in setup reaches the open Mini App and shows the cards with the last
    choice preselected.
- **Screen reader labels:** the radio group and each card's label read correctly
  (`read_page`).

Docs:

- ADR 0023 and the game page: part 3 built; the formation texts.
- Part 2's plan table: part 3 built. This plan's status and "Done when".

## Not in this part

- Switching `caps.initialState` to the setup, play tests on phones, and removing F3 (part 4).
- Turn notices and the chat message during the setup, and the competitive setup lobby (part 4;
  Cap Football has no time control yet).
- A rematch button inside the Mini App: rematches stay in the chat, as for every game.
- Changing the formation after confirming: refused by the engine (ADR 0023, point 3).

## Results

Changes from the plan, as built:

- **Names.** The cap component kept its name, `Token` (`CAP` is the cap radius). The pure rules
  live in `caps/phase.ts`, not `setup.ts`: on a case-insensitive file system it clashes with
  `Setup.tsx`.
- **Remembering.** The last choice is stored when the player's own view shows it confirmed,
  from whichever device, not when the button is tapped, so a refused choice isn't remembered.
- **The reveal.** At 375 px "Ben plays Diamond · 47% max power" was cut off and the status
  wrapped. The player who kicks off reads "vs Diamond · 47% max power", the same length for any
  opponent; the other player reads "Ben plays Diamond". The status no longer wraps.
- **Accessibility.** Each radio has an explicit name ("Diamond, 1–1–2–1") and its line as
  description, in a `radiogroup` named "Choose your formation". The hidden radios sit inside
  their cards, so focusing one never scrolls the page, and a focused card gets an outline.
- **Wide screens.** The cards keep to `max-w-md`.

Checks:

- **Step A.** The match pitch's markup in the Lab hashed the same before and after (the pitch
  without pieces, and a cap), so the drawing is unchanged.
- **Lab, 375×812.** Every view of the setup screen fits without scrolling; tapping a card and
  the arrow keys change the selection and the button ("Play Defensive"); confirming starts
  that formation against the other team's.
- **Two players.** A local match created in setup: Ada saw the cards with Balanced preselected
  (empty storage), chose Attacking and got "Waiting for Ben to choose…"; Ben's Diamond, posted
  from outside, revealed both formations on the pitch with "vs Diamond · 47% max power". Ada's
  kick-off was predicted at once with a single `POST`. A new round created in setup brought
  the cards back with Attacking preselected.
- **Vs bot.** One tap on "Play Attacking" went straight to Ada's kick-off with the bot's
  formation.
- **Desktop.** The cards keep a phone's width. No console errors.

## Done when

- [x] A–E committed on `feature/caps-formations`, and `pnpm check` passes.
- [x] A setup round can be played in the browser, two players and vs bot, with the waiting
      line, the reveal and the last choice remembered.
- [x] The match pitch renders as before (checked by hashing its markup before and after
      step A, since the Lab's kick-off offsets are random).
- [x] The cards fit the mobile preset and read correctly as a radio group.
