# ADR 0025: Announced games

- Status: accepted (2026-12-15)
- Builds on: ADR 0021 (friends' tournament site)

## Context

Before the friends' tournament (ADR 0021), the group will try the games for a few days, and the
plan is to reveal them one a day: rock, paper, scissors on the first day, tic-tac-toe on the
second, Four in a row on the third, and so on. Every game is already built and in production.

The bot shows its games in several places, all built from the same list (`availableGames`): the
commands menu that the server publishes on start, the `/start`, `/help` and group welcome texts,
and the inline results (`@bot` in any chat). The texts also named `/walls` and `/four` by hand in
the turn reminders line. Hiding a game from the menu alone would leave it in the rest, and the
inline results are what people try first.

## Decision

1. **Available and announced are two lists.** A game is _available_ when it can be played here
   (a Mini App game needs the Mini App URL), as before. It is _announced_ when the bot also shows
   it in public. Announced games are a subset of the available ones.
2. **What announced changes:** the commands menu, `/start`, `/help`, the group welcome and the
   inline results show the announced games only. The turn reminders line is built from the
   announced Mini App games, and left out when there are none.
3. **What it doesn't change:** every available game keeps its command, invitations, callbacks,
   renders, turn notices, clocks and Mini App routes. A game that isn't announced is still played
   by whoever sends its command, and games already started go on as before. Inline, the twin of
   sending the command is typing it exactly after `@bot` (`@bot fleet`): that offers the game too.
   A partial text (`@bot wall`) only finds announced games.
4. **Set with `BOT_GAMES_ANNOUNCED`,** the announced games' commands, comma-separated
   (`rps,three`), in the catalog order whatever the order written. Unset or empty means every
   game, so the test bot and the behaviour without the variable don't change. An unknown command
   stops the server at start: a typo would otherwise hide a game without anyone noticing.
5. **Revealing a game is changing the variable in Railway.** The change restarts the service, and
   the server publishes the commands menu on every start.

## Alternatives considered

- **A schedule by date** in the code or the environment. It reveals games without anyone acting,
  but a day's delay in the group means a code or config change anyway, and the menu would need a
  daily job to republish it, since today it is published only on start. A list we edit by hand is
  simpler and easier to undo.
- **Hidden games refused** ("coming soon"). The goal is a reveal, not a lock: the organiser and
  anyone told about a game early can still try it, and no game in progress can break.
- **The menu per chat** (`setMyCommands` with a `chat` scope) for the tournament group only. It
  would keep the rest of Telegram unchanged, but needs the group's id in the config and leaves
  `/start`, `/help` and the inline results showing every game.

## Consequences

- During the reveal, `/start`, `/help` and `@bot` show fewer games to everyone, not just to the
  tournament group. When the reveal ends, the variable is removed.
- Telegram clients cache the commands menu: a newly revealed game may take a while to appear, or
  need the chat to be reopened. Reveal it a little before announcing it in the group.
- The order of the reveal should follow the tournament's schedule
  (`apps/tournament/src/data/tournament.ts`), so no round uses a game that hasn't been revealed.
