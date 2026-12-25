# Plan: competitive mode video

A short video for the tournament's group: what the competitive mode is, why it is better for the
tournament, and how to turn it on. It follows the invitation video and reuses its project. The mode
itself is in [ADR 0019](../adr/0019-competitive-mode.md) and, for Cap Football,
[ADR 0024](../adr/0024-cap-football-competitive-mode.md).

Status: in progress (2026-12-25) on `feature/competitive-video`: steps A to F are built, with the voice
and both final renders, approved by the organiser. Of step G, the rules and the message are written; the
commit and sending the video are left to the organiser.

## Decided

- **About 50 seconds,** vertical (1080×1920, 30 fps), same character, voice and style as the
  invitation. It must be understood with the sound off.
- **One idea to remember:** first Competitive, then Join.
- **Competitive is the tournament's normal mode, not an obligation:** both players may agree to play
  casual. The voice says "lo normal", not "por defecto", because the bot's games start casual and
  somebody has to tap the button.
- **Cheating is "más difícil",** not impossible (ADR 0019, section 9).

## Script

| Take | Voice                                                                         | Picture                                                    | On screen                            |
| ---- | ----------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------ |
| 1    | En el torneo, lo normal es jugar en modo competitivo. ¿Qué cambia?            | The character's close-up (`07-xes-commitment`)             | MODO COMPETITIVO                     |
| 2    | En casual, respondes cuando puedes: en un minuto… o mañana.                   | The table clock (`09-clock`), its hands going round        | CASUAL · Sin prisa                   |
| 3    | En competitivo, jugáis los dos a la vez y con reloj. Si te duermes, lo pagas. | The `clocks` clip, down to zero                            | COMPETITIVO · En directo y con reloj |
| 4    | Así ninguna partida se queda a medias, y hacer trampas es más difícil.        | The empty chair (`11-empty-chair`), then a wax seal        | Sin partidas muertas · Juego limpio  |
| 5    | Activarlo es fácil. Escribe en el grupo el comando del juego.                 | Screen recording: the command list and `/caps`             | 1. Envía el comando                  |
| 6    | Y antes de que nadie se una, pulsa Competitive.                               | Screen recording: zoom to the button, and the tap          | 2. Pulsa ⏱ Competitive               |
| 7    | ¿Ves el cronómetro en el mensaje? Ahora sí: que tu rival pulse Join.          | Recording held: zoom to "⏱ Competitive · 2+3", then Join   | 3. Tu rival pulsa Join               |
| 8    | Entrad los dos, preparaos en menos de dos minutos, y a jugar.                 | New clip `ready-lobby`: both ready, then the countdown     | 4. Preparaos · 2 minutos             |
| 9    | ¿Preferís jugar sin reloj? También vale, si los dos estáis de acuerdo.        | A chat in which both players agree on it                   | Casual: solo si lo acordáis los dos  |
| 10   | Si no, recuérdalo: primero Competitive, después Join.                         | The room, with the two buttons stamped one after the other | 1.º COMPETITIVE → 2.º JOIN           |

Take 8 used to say "pulsad Ready". That is only true for Four in a row, Walls, Wall Race and Dots and
boxes: in Cap Football being ready is choosing a formation, and in Sink the Fleet, placing the fleet.
"Preparaos" covers the six games.

## Screen recording

The organiser's recording of 2026-12-25: 19 s, 1206×2622, activating the mode with `/caps`.

| Seconds   | What it shows                                          | Used in |
| --------- | ------------------------------------------------------ | ------- |
| 5–6       | The whole list of commands (before 5, a message shows) | Take 5  |
| 7.5–10    | `/caps` sent and the invitation arrives                | Take 5  |
| 13.5–14.6 | The tap on "⏱ Competitive" and the message changing    | Take 6  |
| 16–19     | The message with "⏱ Competitive · 2+3", still          | Take 7  |

- **Privacy:** it shows other members' names and messages. Every shot is cropped to the command list
  or to the invitation, and what remains around them is covered. No frame may show anybody else.
- **The button then says "Casual".** That is what it would switch to, not the current mode, so take
  7 points at the stopwatch line in the message.
- The recording has no visible finger: the edit draws one for the taps on Competitive and Join.
- It stays out of git, like the other recordings.

## Steps

### A. Starting point

1. Branch `feature/competitive-video` from `feature/tournament-format`, the only branch with
   `apps/tournament-video` and `apps/video-capture`. That branch isn't pushed: it exists only on the
   organiser's machine, so push it first (with their OK).
2. Work in the main checkout, where the ignored voice, sounds and clips already are. Commit or move
   this plan first.
3. Write the script in `docs/tournament/video/competitive/script.md`, from the table above.

**Done when** the invitation's tests pass on the new branch, before anything changes.

### B. Clips

1. **Recording:** convert it to 1080 px wide, 30 fps and H.264, without sound, in an ignored
   `apps/tournament-video/recordings/`. Set the crops and check them frame by frame for names.
2. **`ready-lobby`:** add the ready lobby to `apps/video-capture/src/backend.ts`, which doesn't
   support it yet: status `lobby`, `POST /ready`, the opponent getting ready, and the 3-second
   countdown. Then a scenario with Four in a row and made-up names, and its test.

**Done when** both clips play at 1080 px wide and the `clocks` clip still records as before.

### C. Two videos in one project

1. `src/timeline.ts`: `planVideo` takes the list of takes instead of reading `TAKES`; add the takes of
   the new video, with voice files named `competitive-01` to `competitive-10`.
2. `src/music.ts`: the silence and the ending come from each video, not from the takes "7", "8" and
   "end".
3. `src/media.ts` and `scripts/assets.ts`: add the new clips and lines, and cut the music for the
   longer video.
4. `src/root.tsx` and `package.json`: compositions `competitive` and `competitive-draft`, with a script
   to render each.

**Done when** the invitation keeps its length and its takes' times, checked by a test.

### D. Takes

1. New: the chat shot (crop, zoom, cover and finger), the numbered step caption, and the two buttons of
   take 10.
2. Reused: `Still`, `Caption`, `Clip`, `Sound`, the clock and the seals.
3. Render the draft without voice, with the guide on. **The organiser reviews the pictures and texts
   here,** before any credit is spent.

### E. Voice

1. Generate the 10 lines with ElevenLabs: voice "Jorge" and model `eleven_v4`, as in the invitation.
   About 650 characters. **It spends the organiser's credits, so it needs their OK.**
2. Tones: `[serious]` in 1, `[warmly]` in 2 and 9, `[mischievously]` in 3, `[excited]` in 5–8.
3. Even them out to -16 LUFS and save them in `apps/tournament-video/voice/`.
4. Check "Competitive" and "Join" by ear: a Spanish voice may misread them. If so, write them as they
   sound, for the generation only.

### F. Final edit

1. Render with the voice, adjust the cuts to it, and render two versions: with and without music.
   The invitation's song is under copyright, so that version is only for the private group.
2. Check the result:
   - a frame every second, looking for other people's names, cut-off texts and wrong buttons;
   - a transcription of the audio against the script;
   - the length, under 55 s;
   - lint, typecheck and tests of both apps, run at the same time.
3. **The organiser watches it on a phone,** with and without sound.

### G. Rules and message

1. ADR 0021 and the site's text under the fixtures (`apps/tournament/src/site/sections.tsx`) present
   competitive as the only way to play. Add that both players may agree on casual.
2. Write the message that goes with the video: only whoever sends the command can turn the mode on; if
   somebody joins too soon, send the command again; without an agreement, it is played in competitive;
   in Cap Football, running out of time is a goal for the opponent and not a loss.
3. Commit and open a PR when the organiser asks. The organiser sends the video to the group.

## Settled by the organiser (2026-12-25)

- **No agreement between the players:** the match is played in competitive.
- **A casual match left unfinished when the league closes:** the organiser decides its result.

## Risks

| Risk                                           | Answer                                                          |
| ---------------------------------------------- | --------------------------------------------------------------- |
| Somebody's name or message is seen             | Tight crops, covers, and a check of every second (B, F)         |
| Changing the shared code breaks the invitation | A test of its times, and its rendered files are not overwritten |
| The voice makes the video too long             | Shorten takes 2 and 9 first; the steps are the last to cut      |
