// Cap Sumo's board: the platform, its next edge, the caps and the pull.
import type { Seat } from '@xesmona/games';
import {
  CAP,
  CENTRE,
  MAX_SHOT,
  MIN_SHOT,
  SIZE,
  START_RADIUS,
  TEAM,
  mirror,
  roundedShot,
  team,
  type Caps,
  type Move,
} from '@xesmona/games/cap-sumo';
import { firstContact, type Shots } from '../slingshot/aim';
import { Guide } from '../slingshot/PullGuide';
import { useSlingshot } from '../slingshot/useSlingshot';
import { IronToken, IronTokenDefs } from './IronToken';
import type { Falling } from './replay';
import './sumo.css';

/** The drawing, with a 16-unit margin around the platform. */
const VIEW = { left: -16, top: -16, width: SIZE + 32, height: SIZE + 32 };
const SHOTS: Shots = { radius: CAP, min: MIN_SHOT, max: MAX_SHOT, round: roundedShot };
/** Nothing stops a cap but another cap, so the path goes on past the edge; the guide fades it. */
const REACH = 2 * SIZE;

interface Props {
  caps: Caps;
  radius: number;
  /** The radius after the next shrink; the same as `radius` when there are no more. */
  next: number;
  /** The platform shrinks after this shot or the next: its next edge stands out. */
  soon?: boolean;
  falling?: readonly Falling[];
  /** The cap the bot is about to shoot. */
  highlight?: number | undefined;
  flipped?: boolean;
  /** The seat that may shoot, with `onShoot`. */
  player?: Seat | null;
  onShoot?: ((move: Move) => void) | undefined;
}

export function Platform({
  caps,
  radius,
  next,
  soon = false,
  falling = [],
  highlight,
  flipped = false,
  player = null,
  onShoot,
}: Props) {
  const { field, drag, style, handlers } = useSlingshot<Caps, Seat>({
    shots: SHOTS,
    view: VIEW,
    turn: flipped ? mirror : (p) => p,
    board: caps,
    player,
    capsOf: team,
    onShoot,
  });
  const index = drag ? drag.seat * TEAM + drag.cap : -1;
  const origin = caps[index];
  // From the top of the screen down: a cap covers the side of the one behind it.
  const drawn = caps
    .flatMap((p, i) => (p ? [{ p, i, seat: (i < TEAM ? 0 : 1) as Seat }] : []))
    .sort((a, b) => (flipped ? b.p.y - a.p.y : a.p.y - b.p.y));
  // The board is turned for seat 1, but not the light on the caps.
  const upright = flipped ? 'rotate(180)' : undefined;
  return (
    <div className="sumo-arena" {...handlers} onContextMenu={(e) => e.preventDefault()}>
      <svg
        ref={field}
        viewBox={`${VIEW.left} ${VIEW.top} ${VIEW.width} ${VIEW.height}`}
        className="sumo-board"
        style={style}
        role="img"
        aria-label={
          highlight === undefined
            ? 'Cap Sumo platform. Pull back a cap and release to shoot.'
            : 'Cap Sumo platform. The bot is about to shoot.'
        }
      >
        <defs>
          <IronTokenDefs />
          <radialGradient id="sumo-top">
            <stop stopColor="#f3dcae" />
            <stop offset=".75" stopColor="#e5c48b" />
            <stop offset="1" stopColor="#d3aa6b" />
          </radialGradient>
        </defs>
        <g transform={flipped ? `rotate(180 ${CENTRE.x} ${CENTRE.y})` : undefined}>
          <circle cx={CENTRE.x} cy={CENTRE.y} r={START_RADIUS} fill="#000" opacity=".16" />
          {/* The side of the platform is below it for whoever is looking. */}
          <circle cx={CENTRE.x} cy={CENTRE.y + (flipped ? -12 : 12)} r={radius} fill="#70492a" />
          <circle cx={CENTRE.x} cy={CENTRE.y} r={radius} fill="url(#sumo-top)" data-platform="" />
          <circle
            cx={CENTRE.x}
            cy={CENTRE.y}
            r={radius - 3}
            fill="none"
            stroke="#fff4d8"
            strokeWidth="6"
          />
          {next < radius && (
            <circle
              cx={CENTRE.x}
              cy={CENTRE.y}
              r={next}
              fill="none"
              stroke={soon ? '#cf2f22' : '#8d623a'}
              strokeWidth={soon ? 5 : 3}
              strokeDasharray="12 10"
              opacity={soon ? 0.95 : 0.6}
              data-next-edge=""
            />
          )}
          {drag?.move && origin && (
            <Guide
              settings={undefined}
              origin={origin}
              contact={firstContact(
                origin,
                drag.move,
                CAP,
                caps.flatMap((p, i) => (p && i !== index ? [{ ...p, radius: CAP }] : [])),
                REACH,
              )}
              radius={CAP}
              move={drag.move}
              limit={MAX_SHOT}
            />
          )}
          {/* Below every cap, so that no ring crosses a cap next to it. */}
          {onShoot &&
            drawn.map(({ p, i, seat }) =>
              seat !== player ? null : (
                <g key={i} transform={`translate(${p.x} ${p.y})`}>
                  <g transform={upright}>
                    {index === i ? (
                      <circle
                        r="45"
                        cy="4"
                        fill="#fff"
                        fillOpacity=".4"
                        stroke="#fff"
                        strokeWidth="4"
                      />
                    ) : (
                      <g className="sumo-ready" fill="none">
                        <circle r="42" cy="4" stroke="#1d2b4d" strokeWidth="6.5" opacity=".45" />
                        <circle r="42" cy="4" stroke="#fffaf0" strokeWidth="3.5" />
                      </g>
                    )}
                  </g>
                </g>
              ),
            )}
          {drawn.map(({ p, i, seat }) => (
            <g key={i} transform={`translate(${p.x} ${p.y})`} data-cap={i}>
              <g transform={upright}>
                {highlight === i && (
                  <g data-bot-highlight="">
                    <circle r="55" cy="4" fill="#fff" opacity=".35" />
                    <circle r="45" cy="4" stroke="#fff" strokeWidth="5" fill="none" />
                  </g>
                )}
                <IronToken seat={seat} />
              </g>
            </g>
          ))}
          {falling.map(({ index: i, x, y, progress }) => (
            <g
              key={i}
              transform={`translate(${x} ${y}) scale(${1 - 0.65 * progress})`}
              opacity={1 - progress}
              data-falling={i}
            >
              <g transform={upright}>
                <IronToken seat={i < TEAM ? 0 : 1} />
              </g>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
