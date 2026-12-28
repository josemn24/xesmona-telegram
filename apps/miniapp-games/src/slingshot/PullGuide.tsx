import { useId } from 'react';
import type { Point, Shot } from './aim';
import { guideGeometry, type GuideSettings } from './guide';

/** The arrow, the dotted path and the contact ring of a pull, in board units. */
export function Guide({
  settings,
  origin,
  contact,
  radius,
  move,
  limit,
}: {
  origin: Point;
  /** Where the cap first touches something (`firstContact`). */
  contact: Point;
  radius: number;
  move: Shot;
  limit: number;
  settings: GuideSettings | undefined;
}) {
  const id = useId();
  const { end, opacity, circleOpacity, gradient } = guideGeometry(origin, contact, settings);
  const ratio = Math.hypot(move.dx, move.dy) / limit;
  const angle = (Math.atan2(move.dy, move.dx) * 180) / Math.PI;
  const colour = ratio > 0.84 ? '#ffad4b' : ratio > 0.46 ? '#ffed69' : '#acffce';
  const size = 18 + ratio * 86;
  return (
    <g>
      {opacity > 0 && (
        <>
          {gradient && (
            <defs>
              <linearGradient
                id={id}
                gradientUnits="userSpaceOnUse"
                x1={origin.x}
                y1={origin.y}
                x2={gradient.end.x}
                y2={gradient.end.y}
              >
                <stop offset={gradient.start} stopColor="white" />
                <stop offset={1} stopColor="white" stopOpacity={0} />
              </linearGradient>
            </defs>
          )}
          <line
            x1={origin.x}
            y1={origin.y}
            x2={end.x}
            y2={end.y}
            stroke={gradient ? `url(#${id})` : 'white'}
            opacity={opacity}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="1 13"
          />
        </>
      )}
      {circleOpacity > 0 && (
        <circle
          cx={contact.x}
          cy={contact.y}
          r={radius}
          fill="white"
          fillOpacity=".08"
          stroke="white"
          strokeWidth="2"
          strokeDasharray="5 6"
          opacity={circleOpacity}
        />
      )}
      <g transform={`translate(${origin.x} ${origin.y}) rotate(${angle})`}>
        <path
          d={`M35 -5h${size}v-10l20 15-20 15V5H35Z`}
          stroke="#073c37"
          strokeWidth="2"
          fill={colour}
          strokeLinejoin="round"
        />
      </g>
    </g>
  );
}

/** The power beside the shot, inside a `width` × `height` board. */
export function PowerBadge({
  origin,
  move,
  label,
  flipped,
  width,
  height,
}: {
  origin: Point;
  move: Shot;
  width: number;
  height: number;
  label: string;
  flipped: boolean;
}) {
  // Put the badge beside the shot axis, away from both the arrow and the finger.
  const length = Math.hypot(move.dx, move.dy);
  const x = (-move.dy / length) * 117,
    y = (move.dx / length) * 117;
  const side = (width / 2 - origin.x) * x + (height / 2 - origin.y) * y >= 0 ? 1 : -1;
  const cx = Math.max(54, Math.min(width - 54, origin.x + side * x));
  const cy = Math.max(0, Math.min(height, origin.y + side * y));
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${flipped ? 180 : 0})`}>
      <rect
        x="-43"
        y="-20"
        width="86"
        height="40"
        rx="20"
        fill="#062c29"
        stroke="#a8f4dc"
        strokeWidth="2"
      />
      <text textAnchor="middle" y="8" fill="white" fontSize="23" fontWeight="700">
        {label}
      </text>
    </g>
  );
}
