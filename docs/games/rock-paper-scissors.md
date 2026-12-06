# Rock, paper, scissors

- **Status:** implemented (2026-12-04), outside the roadmap phases. Released, in production.
- **Where:** in the chat, with three buttons on the message. No Mini App.
- **Engine:** [packages/games/src/rock-paper-scissors/](../../packages/games/src/rock-paper-scissors/)
- **Bot handlers:** [apps/bot-games/src/rock-paper-scissors/](../../apps/bot-games/src/rock-paper-scissors/)
  (prefix `rp`, command `/rps`)
- **Decisions:** [ADR 0014](../adr/0014-simultaneous-hidden-moves.md) (simultaneous, hidden
  moves), [ADR 0005](../adr/0005-play-vs-bot.md) (vs bot),
  [ADR 0006](../adr/0006-in-chat-games-inline-keyboards.md) (inline keyboards)

## Rules

Both players choose rock, paper or scissors at the same time. Rock beats scissors, scissors
beats paper, paper beats rock.

- **One throw per game.** There is no score, round count or best-of. A rematch button at the end
  covers players who want a series.
- **Ties:** the same message says "Tie! Both chose ✊. Choose again." and both choose again until
  one wins. Every game has a winner and never ends in a draw.
- **Rankings:** a single throw is almost pure luck, so these games won't count towards rankings
  when they arrive (Phase 6), or will go in a separate one.

## State and moves

| Field      | Meaning                                                                  |
| ---------- | ------------------------------------------------------------------------ |
| `hands`    | Each seat's hand in the current throw, `null` until chosen               |
| `tie`      | The hand both showed in the last tied throw, or `null`                   |
| `attempt`  | Throws played so far (ties); a tap for an older throw is out of date     |
| `starting` | The seat that started the game                                           |
| `turn`     | Informational only: the seat still to choose, else `starting` (ADR 0014) |

A move is a hand, stored as `{ hand: 0 | 1 | 2 }` (rock, paper, scissors). Either seat may
choose while it hasn't. `applyMove` refuses `already_chosen`, `finished` and `invalid_hand`,
never `not_your_turn`.

## How it is played in Telegram

1. `/rps` in a group or `@bot` in any chat (inline mode) posts an invitation.
2. A second player taps "Join", or the creator taps "Play vs bot", which starts the game at once
   because there is a single level.
3. Each hand button carries `rpm:<game>:<hand>:<attempt>`. The attempt is used instead of the
   game version, so the other player's choice doesn't make this tap stale (ADR 0014).
4. A player's tap answers with a private toast ("You chose ✊"), and the message shows only
   "✅ Ada / ⏳ Ben". Both hands are revealed together, with the winner.

## Bot

A single level that picks uniformly at random. Random is optimal in a single throw. The bot
never looks at the state, so it can't use the human's hand even though its reply is saved
together with the human's move.

## Keeping hands hidden

- The chat message never shows a hand before both have chosen. Toasts are seen only by the
  player who tapped.
- The Realtime trigger doesn't broadcast this game type, because the state holds the first
  hand (`supabase/schemas/30_realtime.sql`).
- `game_moves` and `games` have no client policies, and the Mini App API serves only Mini App
  games.
