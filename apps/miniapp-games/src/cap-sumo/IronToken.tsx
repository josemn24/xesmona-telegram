// Cap Sumo's cap: solid iron with an enamel centre. Its shots are a third as fast as Cap Football's,
// so it looks heavier. The top is the size of the physics' cap; the thickness is only drawn.
import type { Seat } from '@xesmona/games';
import { CAP } from '@xesmona/games/cap-sumo';
import { memo } from 'react';
import { Mark } from '../slingshot/Token';

/** How far the side shows below the top. */
const THICKNESS = 8;

/** The gradients `IronToken` uses, for the board's `<defs>`. Their ids are document-wide. */
export function IronTokenDefs() {
  return (
    <>
      <linearGradient id="iron" x2=".3" y2="1">
        <stop stopColor="#7d8a94" />
        <stop offset=".5" stopColor="#4a555e" />
        <stop offset="1" stopColor="#2b343b" />
      </linearGradient>
      <linearGradient id="iron-blue" x2=".2" y2="1">
        <stop stopColor="#2f82dc" />
        <stop offset="1" stopColor="#124a9f" />
      </linearGradient>
      <linearGradient id="iron-amber" x2=".2" y2="1">
        <stop stopColor="#ee7a2b" />
        <stop offset="1" stopColor="#b04413" />
      </linearGradient>
    </>
  );
}

/** One cap in a seat's colours, its top centred on the origin. */
export const IronToken = memo(function IronToken({ seat }: { seat: Seat }) {
  return (
    <>
      <circle r={CAP + 1} cy={THICKNESS + 2} fill="#000a10" opacity=".5" />
      <path
        d={`M${-CAP} 0V${THICKNESS}A${CAP} ${CAP} 0 0 0 ${CAP} ${THICKNESS}V0Z`}
        fill="#1c2329"
        stroke="#0d1216"
        strokeWidth="2"
      />
      <circle r={CAP} fill="url(#iron)" stroke="#0d1216" strokeWidth="2" />
      {/* A light rim, so the iron doesn't get lost against the dark around the platform. */}
      <circle r="30.3" fill="none" stroke="#c3ced6" strokeWidth="1.4" opacity=".75" />
      <circle
        r="23"
        fill={seat === 0 ? 'url(#iron-blue)' : 'url(#iron-amber)'}
        stroke="#12181d"
        strokeWidth="2.6"
      />
      <g transform="scale(.92)">
        <Mark seat={seat} />
      </g>
    </>
  );
});
