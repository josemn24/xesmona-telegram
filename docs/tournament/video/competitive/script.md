# Script: competitive mode video

About 55 seconds, vertical 9:16, for the tournament's group: what the competitive mode is, why it is
better for the tournament and how to turn it on. How it is made is in
[the plan](../../../plans/competitive-mode-video.md). Its texts and times are copied in
`apps/tournament-video/src/competitive-script.ts`: change both.

## Takes

| Take | Voice                                                                         | Picture                                                  | On screen                                   |
| ---- | ----------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------- |
| 1    | En el torneo, lo normal es jugar en modo competitivo. ¿Qué cambia?            | The character's close-up                                 | MODO COMPETITIVO                            |
| 2    | En casual, respondes cuando puedes: en un minuto… o mañana.                   | The table clock, its hands going round                   | CASUAL · Sin prisa                          |
| 3    | En competitivo, jugáis los dos a la vez y con reloj. Si te duermes, lo pagas. | The `clocks` clip, down to zero                          | COMPETITIVO · En directo y con reloj        |
| 4    | Así ninguna partida se queda a medias, y hacer trampas es más difícil.        | The empty chair in front of the board                    | Sin partidas muertas; then Más juego limpio |
| 5    | Activarlo es fácil. Escribe en el grupo el comando del juego.                 | Screen recording: the command list and `/caps`           | 1. Envía el comando                         |
| 6    | Y antes de que nadie se una, pulsa Competitive.                               | Screen recording: zoom to the button, and the tap        | 2. Pulsa Competitive                        |
| 7    | ¿Ves el cronómetro en el mensaje? Ahora sí: que tu rival pulse Join.          | Recording held: zoom to "⏱ Competitive · 2+3", then Join | 3. Tu rival pulsa Join                      |
| 8    | Entrad los dos, preparaos en menos de dos minutos, y a jugar.                 | New clip `ready-lobby`: both ready, then the countdown   | 4. Preparaos · Tenéis 2 minutos             |
| 9    | ¿Preferís jugar sin reloj? También vale, si los dos estáis de acuerdo.        | A chat: "¿Jugamos sin reloj?" "¡Vale, en casual!"        | Solo si lo acordáis los dos                 |
| 10   | Si no, recuérdalo: primero Competitive, después Join.                         | The room, with the two steps stamped one after the other | 1.º COMPETITIVE → 2.º JOIN                  |

## Notes

- **"Lo normal", not "por defecto":** the bot's games start casual, so somebody has to tap the button.
- **"Preparaos", not "pulsad Ready":** in Cap Football being ready is choosing a formation, and in
  Sink the Fleet, placing the fleet.
- **The finger** on `/caps`, Competitive and Join is drawn in the edit: the recording shows none.
- **Privacy:** the recording shows other members' messages. The crops in
  `apps/tournament-video/src/takes/competitive.tsx` leave them out; check them again if they change.
