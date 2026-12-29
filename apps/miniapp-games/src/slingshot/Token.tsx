// Cap Football's cap, and the seats' colours and marks, which every caps game shares.
import type { Seat } from '@xesmona/games';
import { memo } from 'react';

/** The cap's radius, in board units. */
const RADIUS = 32;

export const colours = ['#3099ff', '#ff8a36'] as const;

/** The gradients `Token` uses, for the board's `<defs>`. Their ids are document-wide. */
export function TokenDefs() {
  return (
    <>
      <linearGradient id="rim" x2=".3" y2="1">
        <stop stopColor="#f8ffff" />
        <stop offset=".45" stopColor="#c5dae0" />
        <stop offset=".9" stopColor="#829cb2" />
        <stop offset="1" stopColor="#e4faff" />
      </linearGradient>
      <linearGradient id="blue" x2=".2" y2="1">
        <stop stopColor="#49c8ff" />
        <stop offset=".5" stopColor="#147deb" />
        <stop offset="1" stopColor="#0c3fa6" />
      </linearGradient>
      <linearGradient id="amber" x2=".2" y2="1">
        <stop stopColor="#ffcf63" />
        <stop offset=".5" stopColor="#ff8229" />
        <stop offset="1" stopColor="#bc3b10" />
      </linearGradient>
    </>
  );
}

/** The white mark that tells a seat's caps apart without their colour. */
export function Mark({ seat }: { seat: Seat }) {
  return seat === 0 ? (
    <path d="M-13 12L-3 -12H4L-6 12ZM-2 12L8 -12H15L5 12Z" fill="#fff" />
  ) : (
    <path d="M0 -15L14 0L0 15L-14 0ZM0 -6L-5 0L0 6L5 0Z" fillRule="evenodd" fill="#fff" />
  );
}

/** One cap in a seat's colours, centred on the origin. */
export const Token = memo(function Token({ seat }: { seat: Seat }) {
  return (
    <>
      <circle r={RADIUS + 1} cy="5" fill="#001b21" opacity=".55" />
      <circle r={RADIUS} fill="url(#rim)" stroke="#062e3d" strokeWidth="2" />
      <circle r="29" stroke="#163252" strokeWidth="4" strokeDasharray="2.2 4.3" opacity=".45" />
      <circle
        r="25.8"
        fill={seat === 0 ? 'url(#blue)' : 'url(#amber)'}
        stroke={seat === 0 ? '#103890' : '#a64219'}
        strokeWidth="2.2"
      />
      <path d="M-19 -9Q0 -30 19 -9Q0 -16 -19 -9" fill="#fff" opacity=".28" />
      <Mark seat={seat} />
    </>
  );
});
