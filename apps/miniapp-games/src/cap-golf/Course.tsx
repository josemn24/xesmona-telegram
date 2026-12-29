// Cap Golf's board: the hole, both caps, both balls and the pull. Both players see it the same way
// round.
import type { Seat } from '@xesmona/games';
import {
  BALL,
  CAP,
  DEFAULTS,
  MAX_SHOT,
  ballOf,
  type Frame,
  type Hole,
  type Move,
  type Pieces,
} from '@xesmona/games/cap-golf';
import { memo } from 'react';
import type { Skin } from '../caps/roll';
import { DEFAULT_POWER } from '../slingshot/aim';
import { Guide } from '../slingshot/PullGuide';
import { Token, TokenDefs, colours } from '../slingshot/Token';
import { useSlingshot } from '../slingshot/useSlingshot';
import { SHOTS, contactOf } from './aim';
import { marks, type Skins } from './ball';
import './golf.css';
import { Ground, VIEW } from './Ground';
import type { Dropping } from './replay';

/** A white golf ball with its owner's colour around it and on its stripe, which shows it rolling. */
const Ball = memo(function Ball({ seat, skin }: { seat: Seat; skin: Skin }) {
  const { dimples, stripe } = marks(skin);
  return (
    <>
      <circle r={BALL + 1} cy="3" fill="#001b21" opacity=".5" />
      <circle r={BALL - 1.5} fill="url(#golf-ball)" />
      <path d={dimples} stroke="#a9b6bd" strokeWidth="2.6" strokeLinecap="round" />
      <path
        d={stripe}
        fill="none"
        stroke={colours[seat]}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        data-stripe=""
      />
      <circle r={BALL - 1.5} fill="none" stroke={colours[seat]} strokeWidth="3" />
      <ellipse cx="-5" cy="-7" rx="4.5" ry="3" fill="#fff" opacity=".75" />
    </>
  );
});
const Piece = ({ index, skins }: { index: number; skins: Skins }) => {
  const seat = (index % 2) as Seat;
  return index < 2 ? <Token seat={seat} /> : <Ball seat={seat} skin={skins[seat]} />;
};

interface Props {
  hole: Hole;
  pieces: Frame;
  /** The hole's radius: how near a ball's centre has to be. */
  cup?: number;
  /** How each ball lies. */
  skins: Skins;
  dropping?: readonly Dropping[];
  /** The seat whose cap is ringed: the bot is about to shoot it. */
  highlight?: Seat | undefined;
  /** The seat that may shoot, with `onShoot`. */
  player?: Seat | null;
  onShoot?: ((move: Move) => void) | undefined;
  /** How the pull turns into strength: the higher, the finer the soft shots. */
  curve?: number | undefined;
}

export function Course({
  hole,
  pieces,
  skins,
  cup = DEFAULTS.cup,
  dropping = [],
  highlight,
  player = null,
  onShoot,
  curve,
}: Props) {
  const { field, drag, style, handlers } = useSlingshot<Frame, Seat>({
    shots: SHOTS,
    power: curve === undefined ? DEFAULT_POWER : { ...DEFAULT_POWER, exponent: curve },
    view: VIEW,
    turn: (p) => p,
    board: pieces,
    player,
    capsOf: (board, seat) => [board[seat]!],
    onShoot: onShoot && (({ dx, dy }) => onShoot({ dx, dy })),
  });
  const origin = player === null ? null : pieces[player]!;
  const move = drag?.move;
  return (
    <div className="golf-course" {...handlers} onContextMenu={(e) => e.preventDefault()}>
      <svg
        ref={field}
        viewBox={`${VIEW.left} ${VIEW.top} ${VIEW.width} ${VIEW.height}`}
        className="golf-board"
        style={style}
        role="img"
        aria-label="Cap Golf hole. Pull back your cap and release to hit your ball."
      >
        <defs>
          <TokenDefs />
          <radialGradient id="golf-ball" cx=".38" cy=".32" r=".75">
            <stop stopColor="#fff" />
            <stop offset=".6" stopColor="#f1f4f5" />
            <stop offset="1" stopColor="#aebbc2" />
          </radialGradient>
        </defs>
        <Ground hole={hole} cup={cup} />
        {move && origin && player !== null && (
          <Guide
            settings={undefined}
            origin={origin}
            contact={contactOf(hole, pieces as Pieces, { seat: player, dx: move.dx, dy: move.dy })}
            radius={CAP}
            move={move}
            limit={MAX_SHOT}
          />
        )}
        {onShoot && origin && player !== null && (
          <>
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
            {pieces[ballOf(player)] && (
              <circle
                cx={pieces[ballOf(player)]!.x}
                cy={pieces[ballOf(player)]!.y}
                r={BALL + 8}
                fill="none"
                stroke="#fff"
                strokeWidth="3"
                strokeDasharray="5 5"
              />
            )}
          </>
        )}
        {pieces.map(
          (p, i) =>
            p && (
              <g key={i} transform={`translate(${p.x} ${p.y})`} data-piece={i}>
                {highlight === i && (
                  <g data-bot-highlight="">
                    <circle r="55" cy="4" fill="#fff" opacity=".35" />
                    <circle r="45" cy="4" stroke="#fff" strokeWidth="5" fill="none" />
                  </g>
                )}
                <Piece index={i} skins={skins} />
              </g>
            ),
        )}
        {dropping.map(({ piece, into, x, y, progress }) => (
          <g
            key={piece}
            transform={`translate(${x} ${y}) scale(${1 - 0.6 * progress})`}
            opacity={1 - progress}
            data-dropping={into}
          >
            <Piece index={piece} skins={skins} />
          </g>
        ))}
      </svg>
    </div>
  );
}
