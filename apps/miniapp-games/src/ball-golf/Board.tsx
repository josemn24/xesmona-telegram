// The board of golf with a ball: the hole, both caps, both balls and the pull. A prototype for the Lab.
import type { Seat } from '@xesmona/games';
import { BALL, HOLE, ballOf, type Frame, type Pieces } from '@xesmona/games/ball-golf';
import { CAP, MAX_SHOT, type Move } from '@xesmona/games/cap-golf';
import { memo } from 'react';
import { SHOTS } from '../cap-golf/aim';
import type { Skin } from '../caps/roll';
import '../cap-golf/golf.css';
import { Ground, VIEW } from '../cap-golf/Ground';
import { Guide } from '../slingshot/PullGuide';
import { Token, TokenDefs, colours } from '../slingshot/Token';
import { useSlingshot } from '../slingshot/useSlingshot';
import { preview } from './aim';
import { marks, type Skins } from './ball';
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
  pieces: Frame;
  cup: number;
  /** How each ball lies. */
  skins: Skins;
  /** How much of the hit ball's path to show, in board units. */
  path?: number;
  dropping?: readonly Dropping[];
  /** The seat that may shoot, with `onShoot`. */
  player?: Seat | null;
  onShoot?: ((move: Move) => void) | undefined;
}

export function Board({
  pieces,
  cup,
  skins,
  path = 0,
  dropping = [],
  player = null,
  onShoot,
}: Props) {
  const { field, drag, style, handlers } = useSlingshot<Frame, Seat>({
    shots: SHOTS,
    view: VIEW,
    turn: (p) => p,
    board: pieces,
    player,
    capsOf: (board, seat) => [board[seat]!],
    onShoot: onShoot && (({ dx, dy }) => onShoot({ dx, dy })),
  });
  const origin = player === null ? null : pieces[player]!;
  const move = drag?.move;
  const seen =
    move && player !== null ? preview(HOLE, pieces as Pieces, { seat: player, ...move }) : null;
  return (
    <div className="golf-course" {...handlers} onContextMenu={(e) => e.preventDefault()}>
      <svg
        ref={field}
        viewBox={`${VIEW.left} ${VIEW.top} ${VIEW.width} ${VIEW.height}`}
        className="golf-board"
        style={style}
        role="img"
        aria-label="Golf hole. Pull back your cap and release to hit your ball."
      >
        <defs>
          <TokenDefs />
          <radialGradient id="golf-ball" cx=".38" cy=".32" r=".75">
            <stop stopColor="#fff" />
            <stop offset=".6" stopColor="#f1f4f5" />
            <stop offset="1" stopColor="#aebbc2" />
          </radialGradient>
        </defs>
        <Ground hole={HOLE} cup={cup} />
        {seen?.ball && path > 0 && (
          <line
            x1={seen.ball.from.x}
            y1={seen.ball.from.y}
            x2={seen.ball.from.x + seen.ball.ux * path}
            y2={seen.ball.from.y + seen.ball.uy * path}
            stroke={colours[(seen.ball.piece % 2) as Seat]}
            strokeWidth="6"
            strokeLinecap="round"
            data-ball-path=""
          />
        )}
        {move && seen && origin && (
          <Guide
            settings={undefined}
            origin={origin}
            contact={seen.contact}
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
