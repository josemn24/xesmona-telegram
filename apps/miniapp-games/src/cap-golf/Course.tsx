// Cap Golf's board: a hole with its walls, sand and water, the caps and the pull. Both players see
// it the same way round.
import type { Seat } from '@xesmona/games';
import {
  CAP,
  DEFAULTS,
  HEIGHT,
  MAX_SHOT,
  WALL,
  WIDTH,
  teeFor,
  type Caps,
  type Hole,
  type Move,
} from '@xesmona/games/cap-golf';
import { Guide } from '../slingshot/PullGuide';
import { Token, TokenDefs } from '../slingshot/Token';
import { useSlingshot } from '../slingshot/useSlingshot';
import { SHOTS, contactOf } from './aim';
import type { Dropping } from './replay';
import './golf.css';

/** The drawing, with a 16-unit margin for the edge around the board. */
const VIEW = { left: -16, top: -16, width: WIDTH + 32, height: HEIGHT + 32 };

interface Props {
  hole: Hole;
  caps: Caps;
  /** The hole's radius: how near a cap's centre has to be. */
  cup?: number;
  dropping?: readonly Dropping[];
  /** The seat whose cap is ringed: the bot is about to shoot it. */
  highlight?: Seat | undefined;
  /** The seat that may shoot, with `onShoot`. Its cap shows on the tee before its first shot. */
  player?: Seat | null;
  onShoot?: ((move: Move) => void) | undefined;
}

export function Course({
  hole,
  caps,
  cup = DEFAULTS.cup,
  dropping = [],
  highlight,
  player = null,
  onShoot,
}: Props) {
  const placeOf = (board: Caps, seat: Seat) =>
    board[seat] ?? teeFor(hole, board[seat === 0 ? 1 : 0]);
  const { field, drag, style, handlers } = useSlingshot<Caps, Seat>({
    shots: SHOTS,
    view: VIEW,
    turn: (p) => p,
    board: caps,
    player,
    capsOf: (board, seat) => [placeOf(board, seat)],
    onShoot: onShoot && (({ dx, dy }) => onShoot({ dx, dy })),
  });
  const origin = player === null ? null : placeOf(caps, player);
  const shown = caps.map((p, seat) => (seat === player ? origin : p));
  return (
    <div className="golf-course" {...handlers} onContextMenu={(e) => e.preventDefault()}>
      <svg
        ref={field}
        viewBox={`${VIEW.left} ${VIEW.top} ${VIEW.width} ${VIEW.height}`}
        className="golf-board"
        style={style}
        role="img"
        aria-label="Cap Golf hole. Pull back your cap and release to shoot."
      >
        <defs>
          <TokenDefs />
          <pattern id="golf-grass" width="200" height="200" patternUnits="userSpaceOnUse">
            <rect width="200" height="200" fill="#5fa655" />
            <rect width="200" height="100" fill="#69b05e" />
          </pattern>
          <radialGradient id="golf-cup">
            <stop stopColor="#0a1209" />
            <stop offset=".8" stopColor="#152113" />
            <stop offset="1" stopColor="#2b3f27" />
          </radialGradient>
        </defs>
        <rect x="-16" y="-16" width={WIDTH + 32} height={HEIGHT + 32} rx="20" fill="#7a4d2b" />
        <rect width={WIDTH} height={HEIGHT} fill="url(#golf-grass)" />
        {hole.sand.map(({ left, top, right, bottom }) => (
          <rect
            key={`${left} ${top}`}
            x={left}
            y={top}
            width={right - left}
            height={bottom - top}
            fill="#ecd59a"
            stroke="#cdb06d"
            strokeWidth="4"
          />
        ))}
        {hole.water.map(({ left, top, right, bottom }) => (
          <rect
            key={`${left} ${top}`}
            x={left}
            y={top}
            width={right - left}
            height={bottom - top}
            fill="#3a8fcb"
            stroke="#2a6d9f"
            strokeWidth="4"
          />
        ))}
        <circle cx={hole.tee.x} cy={hole.tee.y} r={CAP + 8} fill="#fff" opacity=".22" />
        <circle
          cx={hole.cup.x}
          cy={hole.cup.y}
          r={cup}
          fill="url(#golf-cup)"
          stroke="#f4f8ee"
          strokeWidth="4"
          data-cup=""
        />
        {hole.walls.map(({ from, to }) => {
          const line = { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
          return (
            <g key={`${from.x} ${from.y}`} strokeLinecap="round">
              <line
                {...line}
                transform="translate(0 7)"
                stroke="#1d3318"
                strokeOpacity=".4"
                strokeWidth={2 * WALL}
              />
              <line {...line} stroke="#7a4d2b" strokeWidth={2 * WALL} />
              <line {...line} stroke="#a8703f" strokeWidth={WALL} />
            </g>
          );
        })}
        {drag?.move && origin && player !== null && (
          <Guide
            settings={undefined}
            origin={origin}
            contact={contactOf(hole, origin, caps[player === 0 ? 1 : 0], drag.move)}
            radius={CAP}
            move={drag.move}
            limit={MAX_SHOT}
          />
        )}
        {onShoot && origin && (
          <circle
            className={drag ? undefined : 'golf-ready'}
            cx={origin.x}
            cy={origin.y}
            r={drag ? 45 : 42}
            fill="#fff"
            fillOpacity={drag ? 0.4 : 0}
            stroke="#fff"
            strokeWidth="4"
          />
        )}
        {shown.map(
          (p, seat) =>
            p && (
              <g key={seat} transform={`translate(${p.x} ${p.y})`} data-cap={seat}>
                {highlight === seat && (
                  <g data-bot-highlight="">
                    <circle r="55" cy="4" fill="#fff" opacity=".35" />
                    <circle r="45" cy="4" stroke="#fff" strokeWidth="5" fill="none" />
                  </g>
                )}
                <Token seat={seat as Seat} />
              </g>
            ),
        )}
        {dropping.map(({ seat, into, x, y, progress }) => (
          <g
            key={seat}
            transform={`translate(${x} ${y}) scale(${1 - 0.6 * progress})`}
            opacity={1 - progress}
            data-dropping={into}
          >
            <Token seat={seat} />
          </g>
        ))}
      </svg>
    </div>
  );
}
