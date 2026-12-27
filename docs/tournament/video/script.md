# Script: invitation video

The final script for the [invitation video](README.md): about 73 seconds, vertical 9:16, no dates.
Texts in Spanish are the ones to be said, shown or sent.

## Voice

One take per line. The pauses in italics are directions, not text to be said.

1. Esta Navidad, la sobremesa se juega.
2. Llega el torneo Xes Games Christmas Edition.
3. Muros, barcos, chapas, cuatro en raya… Seis juegos, y todos en Telegram.
4. Primero, la liga: seis jornadas, y en cada una, un rival nuevo.
5. Los ocho mejores pasan a las eliminatorias. Ahí, quien pierde, a casa.
6. Se juega con reloj: si te duermes, lo pagas.
7. Solo te pedimos una cosa: _(pausa)_ compromiso.
8. Una partida al día. Unos minutos.
9. Cada jornada tiene su hora de inicio. A partir de ahí, acuerda con tu rival cuándo jugáis.
10. ¿Un día imposible? Podéis recuperarla antes de que cierre la liga.
11. Pero no lo dejes pasar: al otro lado hay un amigo esperando.
12. Si puedes dedicarle unos minutos al día, queda un sobre por abrir: el tuyo. _(pausa)_ ¿Te
    apuntas?

**Tone:** epic in 1–2, quick in 3–6, serious but warm in 7–11, with a smile in 12.

**Alternatives**

- Take 3, if not all six games are used: "Varios juegos, y todos en Telegram."
- Take 8, if there isn't a round every day: "Una partida por jornada. Unos minutos." Its on-screen
  text becomes "1 partida por jornada", and take 12 starts "Si puedes dedicarle unos minutos a cada
  jornada…".

### Generating the voice

The voice is generated with ElevenLabs.

- **Voice:** "Jorge - Natural, Warm and Engaging" (`U62VbhcRtDhKaKU23lzX`), Spanish from Spain, to go
  with "jugáis" and "podéis", with the model `eleven_v4`. The same voice for the 12 takes.
- **Tone:** a tag at the start of the text: `[dramatically]` in 1–2, `[excited]` in 3–5,
  `[mischievously]` in 6, `[serious]` in 7 and at the start of 11, `[warmly]` in 8–12 and `[playful]`
  in "¿Te apuntas?".
- **One audio file per take** (`take-01`, `take-02`…), in `apps/tournament-video/voice/`, so a line
  can be repeated or moved without touching the rest. Takes 3, 7 and 12 are generated in one go, with
  `[pause]` between their parts, so they sound natural, and then cut: `take-03-1` to `take-03-5`, so
  each name lands on its game ([cuts](#take-3-the-six-games)), and `take-07-1`, `take-07-2`,
  `take-12-1` and `take-12-2`, to set the pause in the edit.
- **Leave the directions out of the text:** _(pausa)_ would be read aloud.
- **Loudness:** every file at about -16 LUFS. The files as generated are in `voice/originals/`.
- **Check by ear** "Xes Games Christmas Edition" (take 2), a Spanish voice may misread it. If it
  does, write it as it sounds for the generation only.
- **Timing:** the storyboard's times are estimates. The [edit](../../../apps/tournament-video/README.md)
  makes a take longer if its voice needs it. Its texts and times are copied in `src/timeline.ts`:
  change both.

## Storyboard

| Take | Time    | Picture                                                                                           | On screen                                                |
| ---- | ------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1    | 0–4 s   | Snowy window; the character holds up the scroll                                                   | La sobremesa se juega                                    |
| 2    | 4–9 s   | The seal breaks and the trophy appears, with a gleam                                              | XES GAMES · CHRISTMAS EDITION                            |
| 3    | 9–19 s  | Six envelopes open at once onto real matches ([cuts](#take-3-the-six-games))                      | Each game's name; 6 juegos · En Telegram                 |
| 4    | 19–25 s | The league table; the camera goes to the line between the 8th and the 9th, and those below fade   | Liga · 6 jornadas                                        |
| 5    | 25–31 s | The bracket, followed tie by tie down to the champion, who gets the trophy                        | Pasan los 8 mejores                                      |
| 6    | 31–35 s | Two clocks running down, to zero                                                                  | Si te duermes, lo pagas                                  |
| 7    | 35–39 s | Everything stops, in silence; close-up of the character                                           | COMPROMISO                                               |
| 8    | 39–43 s | A calendar; a wax seal is stamped on each round, J1 to J6                                         | 1 partida al día · Unos minutos                          |
| 9    | 43–50 s | A clock gets to 20:00 (an example); a chat: "¿A las 22:00?" "¡Hecho!"; the clock goes on to 22:00 | 20:00 · Se abre la jornada; then Vosotros elegís la hora |
| 10   | 50–55 s | An unopened envelope moves to the next day, along a dashed line                                   | ¿Hoy no puedes?; then Recupérala antes del cierre        |
| 11   | 55–60 s | An empty chair in front of the board                                                              | Tu rival cuenta contigo                                  |
| 12   | 60–68 s | Movement returns; a sealed envelope addressed to "Tú"                                             | ¿Te apuntas?                                             |
| End  | 68–73 s | The trophy, no voice                                                                              | Responde: ME APUNTO, on the ribbon                       |

- **Transitions:** clean cuts from take 3 to take 7, so the clock at zero gives way at once to the
  close-up; short fades in the rest.
- **The calendar has no weekdays or dates:** they are provisional.

### Take 3: the six games

Only the decisive moment of each match, in the order the voice names them. "Clip" is the part to use
of each recording of [`apps/video-capture`](../../../apps/video-capture/README.md), to the nearest
quarter of a second or so: fine-tune it in the edit.

| In the take | Picture                                      | Clip                        | Voice             |
| ----------- | -------------------------------------------- | --------------------------- | ----------------- |
| 0.0–0.8 s   | The six seals break at once                  | –                           | –                 |
| 0.8–2.0 s   | Walls: the wall blocks the way               | `walls`, 0.9–2.1 s          | "Muros…"          |
| 2.0–3.2 s   | Sink the Fleet: the last shot sinks the ship | `sink-the-fleet`, 1.9–3.1 s | "barcos…"         |
| 3.2–4.8 s   | Cap Football: shot, rebound and goal         | `cap-football`, 1.4–3.0 s   | "chapas…"         |
| 4.8–6.0 s   | Four in a row: the winning diagonal          | `four-in-a-row`, 1.8–3.0 s  | "cuatro en raya…" |
| 6.0–7.0 s   | Wall Race: the jump that wins                | `wall-race`, 2.2–3.2 s      | "Seis juegos…"    |
| 7.0–8.0 s   | Dots and boxes: the last two boxes           | `dots-and-boxes`, 1.9–2.9 s | "…y todos…"       |
| 8.0–10.0 s  | The six games in a grid                      | Last frame of each          | "…en Telegram."   |

- **On-screen text:** each game's name on a red ribbon, as the bot shows it ("Four in a row"), so
  players recognise it in the group. "6 juegos · En Telegram" appears only over the final grid.
- **Framing:** zoom in on the board, leaving out "You win!" and "Back to the chat".

## Message sent with the video

Sign-up closes on Saturday, 26 December 2026, that day included.

> 🏆 **Xes Games Christmas Edition**
>
> Una liga de 6 jornadas y eliminatorias para los 8 mejores. Las fechas, muy pronto.
>
> 🤝 **El compromiso:** una partida al día, de unos minutos. Cada jornada tiene una hora de inicio;
> desde ahí, acuerda con tu rival cuándo jugáis. Tenéis que estar los dos conectados a la vez.
>
> ⏱ **Si no podéis ese día,** recuperadla antes del cierre de la liga. Si queda sin jugar, gana
> quien estuvo disponible; si no lo estuvo ninguno, 0 puntos para ambos. En eliminatorias, cada
> cruce tiene 24 horas.
>
> 🌐 Tu nombre de Telegram saldrá en la web pública del torneo. Si prefieres un apodo, dímelo.
>
> ¿Juegas? Responde **ME APUNTO**. Tienes hasta el **sábado 26 de diciembre**, incluido.

The message also asks for the players' consent to show their names, which ADR 0021 requires before
the site goes live. The number of players must be 12, 14, 16 or 18.

## Where the rules come from

The script simplifies the format of [ADR 0021](../../adr/0021-friends-tournament-site.md). If that
changes, review:

| Rule                                                              | Takes |
| ----------------------------------------------------------------- | ----- |
| 6 rounds, a different opponent in each                            | 4     |
| The top 8 go to single-game knockouts; a draw is replayed         | 5     |
| Competitive mode; in Cap Football, time out is a goal, not a loss | 6     |
| A match isn't played before its round's start time                | 9     |
| League matches may be played until the league closes              | 10    |
