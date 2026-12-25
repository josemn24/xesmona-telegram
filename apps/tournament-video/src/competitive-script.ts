// The script of the competitive mode video and its timing: docs/tournament/video/competitive/script.md.
import type { Take } from './timeline';

export const COMPETITIVE_TAKES = [
  {
    id: '1',
    seconds: 5,
    voice: [
      {
        name: 'competitive-01',
        text: 'En el torneo, lo normal es jugar en modo competitivo. ¿Qué cambia?',
      },
    ],
  },
  {
    id: '2',
    seconds: 4.5,
    voice: [
      {
        name: 'competitive-02',
        text: 'En casual, respondes cuando puedes: en un minuto… o mañana.',
      },
    ],
  },
  {
    id: '3',
    seconds: 6.5,
    voice: [
      {
        name: 'competitive-03',
        text: 'En competitivo, jugáis los dos a la vez y con reloj. Si te duermes, lo pagas.',
      },
    ],
  },
  {
    id: '4',
    seconds: 5.5,
    voice: [
      {
        name: 'competitive-04',
        text: 'Así ninguna partida se queda a medias, y hacer trampas es más difícil.',
      },
    ],
  },
  {
    id: '5',
    seconds: 5,
    voice: [
      {
        name: 'competitive-05',
        text: 'Activarlo es fácil. Escribe en el grupo el comando del juego.',
      },
    ],
  },
  {
    id: '6',
    seconds: 4.5,
    voice: [{ name: 'competitive-06', text: 'Y antes de que nadie se una, pulsa Competitive.' }],
  },
  {
    id: '7',
    seconds: 5.5,
    voice: [
      {
        name: 'competitive-07',
        text: '¿Ves el cronómetro en el mensaje? Ahora sí: que tu rival pulse Join.',
      },
    ],
  },
  {
    id: '8',
    seconds: 6,
    voice: [
      {
        name: 'competitive-08',
        text: 'Entrad los dos, preparaos en menos de dos minutos, y a jugar.',
      },
    ],
  },
  {
    id: '9',
    seconds: 5,
    voice: [
      {
        name: 'competitive-09',
        text: '¿Preferís jugar sin reloj? También vale, si los dos estáis de acuerdo.',
      },
    ],
  },
  {
    id: '10',
    seconds: 5,
    music: 'loud',
    voice: [
      { name: 'competitive-10', text: 'Si no, recuérdalo: primero Competitive, después Join.' },
    ],
  },
] as const satisfies readonly Take[];

export type CompetitiveTakeId = (typeof COMPETITIVE_TAKES)[number]['id'];
