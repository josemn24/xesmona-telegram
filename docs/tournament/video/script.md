# Script: invitation video

The final script for the [invitation video](README.md): about 72 seconds, vertical 9:16, no dates.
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

- **Voice:** Spanish from Spain, to go with "jugáis" and "podéis"; warm and a little epic, not an
  advert's. The same voice and settings for the 12 takes.
- **One audio file per take** (`take-01`, `take-02`…), so a line can be repeated or moved without
  touching the rest.
- **Leave the directions out of the text:** _(pausa)_ would be read aloud. In takes 7 and 12, make
  the pause in the edit, generating each half on its own if needed.
- **Check by ear** "Xes Games Christmas Edition" (take 2), a Spanish voice may misread it. If it
  does, write it as it sounds for the generation only.
- **Timing:** the storyboard's times are estimates. Adjust them to the real length of each take.

## Storyboard

| Take | Time    | Picture                                                               | On screen                           |
| ---- | ------- | --------------------------------------------------------------------- | ----------------------------------- |
| 1    | 0–4 s   | Snowy window; the character holds up the scroll                       | La sobremesa se juega               |
| 2    | 4–9 s   | The seal breaks and the trophy appears                                | XES GAMES · CHRISTMAS EDITION       |
| 3    | 9–16 s  | Envelopes open onto real matches                                      | 6 juegos · En Telegram              |
| 4    | 16–22 s | The league table, with players moving up and down                     | Liga · 6 jornadas                   |
| 5    | 22–28 s | The table turns into the bracket                                      | Pasan los 8 mejores                 |
| 6    | 28–32 s | Two clocks running down                                               | Con reloj ⏱                         |
| 7    | 32–36 s | Everything stops, in silence; close-up of the character               | COMPROMISO                          |
| 8    | 36–40 s | A calendar, each day marked with a wax seal                           | 1 partida al día                    |
| 9    | 40–48 s | A clock at 20:00 (an example), then a chat: "¿A las 22:00?" "¡Hecho!" | Habla con tu rival                  |
| 10   | 48–53 s | An unopened envelope moves to the next day                            | Hasta el cierre de la liga          |
| 11   | 53–59 s | An empty chair in front of the board                                  | Tu rival cuenta contigo             |
| 12   | 59–67 s | Movement returns; a sealed envelope addressed to "Tú"                 | ¿Te apuntas?                        |
| End  | 67–72 s | The trophy, no voice                                                  | Responde: ME APUNTO Y ME COMPROMETO |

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
> ¿Juegas? Responde **ME APUNTO Y ME COMPROMETO**. Tienes hasta el **sábado 26 de diciembre**, incluido.

The message also asks for the players' consent to show their names, which ADR 0021 requires before
the site goes live. The number of players must be 14, 16 or 18.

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
