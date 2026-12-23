# Invitation video: Xes Games Christmas Edition

A short video to send to the potential players of the friends' tournament
([ADR 0021](../../adr/0021-friends-tournament-site.md)). It explains how the tournament works,
asks for commitment and ends by inviting them to join.

- **Status:** three design references and the opening keyframe are ready (2026-12-23).
- **Script, storyboard and message:** [script.md](script.md).
- **Language:** the video and its message are in Spanish, the group's language, so their texts are
  quoted in Spanish here. The rest of the documentation is in English, as in the whole repository.

## The idea

- **Make people want to play, not explain everything.** Tiebreaks, no-shows and exact deadlines
  stay out of the video; the essential ones go in the message sent with it.
- **Commitment is the key message:** flexible about the time, serious about the commitment.
  Whoever joins must be willing to spend a few minutes a day on Xes Games and play their matches.
- **A pact between friends, not a rule.** First ask for little (a few minutes a day), then show
  the flexibility, then say why it matters: a friend is waiting on the other side.
- **One call to action:** reply "ME APUNTO Y ME COMPROMETO". No links, no forms.

What the viewer must understand about playing:

1. One match a day, a few minutes long.
2. Each round has a default start time. It is when the match opens, not a fixed appointment.
3. From then on, the two players agree when to play.
4. If they can't that day, they can play it any day before the league closes.

## Format

| Aspect   | Choice                                                                                        |
| -------- | --------------------------------------------------------------------------------------------- |
| Length   | About 72 seconds                                                                              |
| Shape    | Vertical 9:16 (1080×1920): it will be watched on phones                                       |
| Sound    | Voice-over generated with ElevenLabs; no music for now                                        |
| Captions | Large on-screen texts: it must be understood with the sound off                               |
| Dates    | None in the video: the tournament's are provisional. The sign-up deadline goes in the message |

## Style

A warm Christmas evening drawn like a manga: ink outlines and hatching, a dark blue night outside
and candlelight inside. Epic in tone, with a wink: the whole story is about a game after lunch.

**Colours,** approximate, sampled from the posters:

| Colour     | Hex       | Use                                  |
| ---------- | --------- | ------------------------------------ |
| Night blue | `#101b39` | Backgrounds behind text              |
| Cream      | `#f5e5ca` | Titles and texts                     |
| Dark red   | `#520d0e` | Ribbons behind a command or key word |
| Wax red    | `#882d2c` | Seals, marks on the calendar         |
| Gold       | `#d37623` | Trophy, borders, candlelight         |
| Parchment  | `#e3ad8b` | Envelopes, scrolls, boards           |
| Wood       | `#7a422e` | The table                            |

**Type:** a heavy, condensed display serif in capitals for titles; a sturdy serif in sentence case
for the rest. A few words per screen.

**Recurring elements:** sealed envelopes (each one hides a game), wax seals, the scroll, the snowy
window, the wooden table with candle and nougat, fairy lights, the trophy.

**Motion:** slow pushes into the drawings, falling snow and flickering light. Seals break to reveal
things, and cuts get faster for the games and the clocks. Everything stops, in silence, at "compromiso".

## Reference images

The [artwork index](references/README.md) links to the original PNGs. Use the
[character](references/masters/01-xes.png), [room](references/masters/02-room.png) and
[props](references/masters/03-props.png) to keep later shots consistent with the
[opening keyframe](references/keyframes/01-xes-scroll.png).

The previews below show the visual style of the Telegram campaign.

### 1. Teaser

![Teaser: the host holds a sealed scroll behind seven sealed envelopes](references/01-teaser.webp)

The base for the opening: character, snowy window, table and envelopes, with the slogan "Esta
Navidad, la sobremesa se juega."

### 2. Daily reveal

![Day 4: the host shows the Wall Race board, with four envelopes open](references/02-day-4-wall-race.webp)

How a game is presented: envelopes open one a day, and the dark red ribbon highlights the command.
The board is true to the game (9×11, real start squares); any board drawn for the video should be too.

### 3. Trophy

![Trophy with a Santa hat, two pawns and a small board](references/03-trophy-logo.webp)

The tournament's emblem, for the title and the closing screen. It works small and in a circle.

### 4. Next game poll

![Poll poster with six options for the next game](references/04-next-game-poll.webp)

The more relaxed side of the character, for the closing invitation. Its grid of framed cards also
suits the games' scene. Chess, checkers, Hex and billiards aren't built: don't show them as
tournament games.

## Before producing it

**To check**

- **"Una partida al día"** assumes one round a day. If the final dates have rest days, use the
  alternative line in the script.
- **"Seis juegos"** assumes that the six games with a competitive mode are all used. The games of
  each round aren't chosen yet.
- **Spoilers:** games not revealed in the group yet appear as sealed envelopes.
- **Game names:** the bot shows them in English ("Cap Football"), while a poster says "Fútbol
  Chapas". Show the command (`/caps`) when naming it.
- **The character** closely resembles an existing manga character (Thorfinn, from _Vinland Saga_).
  Fine for a private group; on anything public, prefer the trophy, envelopes and window.

**Material needed**

- [ ] Voice: the 12 takes of the script, generated with ElevenLabs
      ([how](script.md#generating-the-voice)).
- [x] Clips of the six games (take 3), 4 or 5 seconds each, and of the site's table (take 4) and
      bracket (take 5), 6 seconds each, and of the clocks (take 6), 5 seconds, recorded with
      [`apps/video-capture`](../../../apps/video-capture/README.md).
- [x] [Original game posters](references/README.md#game-reveals) and campaign artwork.

**Decided (2026-12-23)**

- The voice is generated with ElevenLabs, not recorded.
- The video has no music for now. Whether to add it is decided later; it would have to be free to
  use.
- The last day to sign up is Saturday, 26 December 2026. It goes in the message, not in the video.

Keep generated audio, recordings and rendered videos out of git: they are heavy. This folder holds only the
documentation and the reference images.
