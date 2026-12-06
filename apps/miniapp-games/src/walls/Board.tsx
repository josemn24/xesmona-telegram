// A Walls board in SVG, 9×9 for Walls and 9×11 for Wall Race, drawn as a running track: lanes of
// squares, a chequered finish line with flags at each goal, striped hurdles for walls and
// helmeted runners for pawns, the viewer's pawn targets as footprints and the ghost of a hurdle
// being dragged. In Walls seat 1 sees it turned 180°, so each player's pawn starts at the
// bottom; in Wall Race both start there. Sized to fit the viewport with the tray, without page
// scroll (iOS expanded ≈ 742 px). The animations' CSS is in index.css.
import type { Outcome, Seat } from '@xesmona/games';
import type { State, WallsVariant } from '@xesmona/games/walls';
import { motion } from 'motion/react';
import { useId, type CSSProperties, type Ref } from 'react';
import { CELL, GROOVE, type Geometry, type Point, type WallPosition } from './geometry';
import type { Ghost } from './useWallDrag';

/** Pawn colours by seat, like the chat's ⚪ and ⚫, each with an outline for both themes. */
export const PAWN_COLORS = [
  { fill: '#f2f2f2', stroke: '#2b2b2b' },
  { fill: '#2b2b2b', stroke: '#f2f2f2' },
] as const;

/** Room around the squares for the finish lines and their flags. */
const PAD = 52;
const WALL_WIDTH = GROOVE + 4;
const ILLEGAL = '#e5484d';
const HURDLE_RED = '#e5484d';
const HURDLE_EDGE = '#3a1d16';

interface BoardProps {
  /** The game's board and notation, and the board's geometry. */
  variant: WallsVariant;
  geometry: Geometry;
  /** For the board's accessible name. */
  name: string;
  state: State;
  outcome: Outcome;
  /** Turned 180° (seat 1 in Walls). */
  flipped: boolean;
  /** Squares the viewer's pawn can move to now; empty when it can't move. */
  targets: readonly number[];
  onMove: (to: number) => void;
  ghost: Ghost | null;
  aim: (Point & { unitsPerPx: number }) | null;
  /** The board group, for mapping pointers into board units. */
  groupRef: Ref<SVGGElement>;
}

/** A wall's box: a bar two squares long, kept inside the grooves at its ends. */
function wallBox(geometry: Geometry, wall: WallPosition) {
  const { x1, y1, x2, y2 } = geometry.wallLine(wall);
  const half = WALL_WIDTH / 2;
  return wall.orientation === 'h'
    ? {
        x: x1 + GROOVE / 2 - half,
        y: y1 - half,
        width: x2 - x1 - GROOVE + WALL_WIDTH,
        height: WALL_WIDTH,
      }
    : {
        x: x1 - half,
        y: y1 + GROOVE / 2 - half,
        width: WALL_WIDTH,
        height: y2 - y1 - GROOVE + WALL_WIDTH,
      };
}

type HurdleTone = 'placed' | 'last' | 'legal' | 'illegal';

/** A hurdle: a red and white striped bar on two dark feet. */
function Hurdle({
  geometry,
  wall,
  tone,
  stripes,
}: {
  geometry: Geometry;
  wall: WallPosition;
  tone: HurdleTone;
  stripes: string;
}) {
  const box = wallBox(geometry, wall);
  const along = wall.orientation === 'h';
  const feet = along
    ? [
        { cx: box.x + 22, cy: box.y + box.height / 2 },
        { cx: box.x + box.width - 22, cy: box.y + box.height / 2 },
      ]
    : [
        { cx: box.x + box.width / 2, cy: box.y + 22 },
        { cx: box.x + box.width / 2, cy: box.y + box.height - 22 },
      ];
  const ghost = tone === 'legal' || tone === 'illegal';
  const bar = (
    <g opacity={ghost ? 0.7 : 1}>
      {feet.map((foot, i) => (
        <circle key={i} {...foot} r={11} fill={HURDLE_EDGE} />
      ))}
      <rect
        {...box}
        rx={WALL_WIDTH / 2}
        fill={tone === 'illegal' ? ILLEGAL : `url(#${stripes})`}
        stroke={tone === 'last' ? 'var(--color-tg-button)' : HURDLE_EDGE}
        strokeWidth={tone === 'last' ? 5 : 2.5}
      />
    </g>
  );
  if (tone !== 'last') return <g pointerEvents="none">{bar}</g>;
  // A new hurdle drops in with a bounce and kicks up dust at its ends.
  const ends = along
    ? [
        { cx: box.x, cy: box.y + box.height / 2 },
        { cx: box.x + box.width, cy: box.y + box.height / 2 },
      ]
    : [
        { cx: box.x + box.width / 2, cy: box.y },
        { cx: box.x + box.width / 2, cy: box.y + box.height },
      ];
  return (
    <g pointerEvents="none">
      {ends.map((end, i) => (
        <circle key={i} {...end} r={18} className="walls-dust" fill="var(--walls-dust)" />
      ))}
      <g className="walls-drop">{bar}</g>
    </g>
  );
}

/**
 * A chequered finish line along the top edge with a flag at each end, waving (faster when
 * someone has just won). Drawn for the bottom edge by turning it 180°.
 */
function FinishLine({
  width,
  checks,
  flag,
  flagStroke,
  cheering,
}: {
  width: number;
  checks: string;
  flag: string;
  flagStroke: string;
  cheering: boolean;
}) {
  const wave = cheering ? 'walls-flag-cheer' : 'walls-flag';
  return (
    <g pointerEvents="none">
      <rect x={0} y={-30} width={width} height={20} fill={`url(#${checks})`} />
      <rect x={0} y={-30} width={width} height={20} fill="none" stroke="#2b2b2b" strokeWidth={2} />
      {(
        [
          // In the track's corners, each flag flying inwards over the line's ends.
          { pole: -24, tip: 6, origin: 'left center' },
          { pole: width + 24, tip: width - 6, origin: 'right center' },
        ] as const
      ).map(({ pole, tip, origin }) => (
        <g key={pole}>
          <line
            x1={pole}
            y1={-2}
            x2={pole}
            y2={-48}
            stroke="#e8e2dc"
            strokeWidth={5}
            strokeLinecap="round"
          />
          <path
            d={`M${pole} -48H${tip}V-28H${pole}Z`}
            fill={flag}
            stroke={flagStroke}
            strokeWidth={2}
            strokeLinejoin="round"
            className={wave}
            style={{ transformOrigin: origin }}
          />
        </g>
      ))}
    </g>
  );
}

/** A runner seen from above: a helmet with a racing stripe and a visor facing its goal. */
function Runner({ seat, up }: { seat: Seat; up: boolean }) {
  const colors = PAWN_COLORS[seat];
  return (
    <g transform={up ? undefined : 'rotate(180)'}>
      <circle r={30} fill={colors.fill} stroke={colors.stroke} strokeWidth={4} />
      <rect x={-4} y={-28} width={8} height={56} rx={4} fill={colors.stroke} opacity={0.45} />
      <path
        d="M-21 -12Q0 -36 21 -12Q0 -22 -21 -12Z"
        fill="#6cc4ff"
        stroke={colors.stroke}
        strokeWidth={2}
      />
    </g>
  );
}

/** Confetti bursting from the winner's pawn, once. */
function Confetti() {
  const colors = ['#e5484d', '#ffd60a', '#3e63dd', '#30a46c', '#f76b15', '#f2f2f2'];
  return (
    <g pointerEvents="none">
      {Array.from({ length: 14 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 14;
        const distance = 70 + (i % 3) * 25;
        const style = {
          '--dx': `${(Math.cos(angle) * distance).toFixed(1)}px`,
          '--dy': `${(Math.sin(angle) * distance).toFixed(1)}px`,
          animationDelay: `${(i % 4) * 0.05}s`,
        } as CSSProperties;
        return (
          <rect
            key={i}
            x={-5}
            y={-3}
            width={10}
            height={6}
            rx={1.5}
            fill={colors[i % colors.length]}
            className="walls-confetti"
            style={style}
          />
        );
      })}
    </g>
  );
}

export function Board({
  variant,
  geometry,
  name,
  state,
  outcome,
  flipped,
  targets,
  onMove,
  ghost,
  aim,
  groupRef,
}: BoardProps) {
  const { board, notation } = variant;
  const { width, height, squareCentre } = geometry;
  const last = state.last;
  // Both seats racing to the same row get one finish line with chequered flags; otherwise each
  // goal row has flags in its pawn's colours: seat 0 heads for the top edge, seat 1 for the
  // bottom one.
  const sharedGoal = board.goalRows[0] === board.goalRows[1];
  const headsUp = (seat: Seat) => board.goalRows[seat] === 0;
  const winner = outcome && outcome !== 'draw' ? outcome.winner : null;
  const placed = (['h', 'v'] as const).flatMap((orientation) =>
    state.walls[orientation].map((at) => ({ orientation, at })),
  );
  const isLast = (wall: WallPosition) =>
    last?.kind === 'wall' && last.orientation === wall.orientation && last.at === wall.at;
  // Two boards never share a page, but ids stay unique anyway.
  const id = useId();
  const checks = `${id}-checks`;
  const stripes = `${id}-stripes`;
  const goals: Seat[] = sharedGoal ? [0] : [0, 1];

  return (
    <svg
      viewBox={`${-PAD} ${-PAD} ${width + 2 * PAD} ${height + 2 * PAD}`}
      className="mx-auto block w-full touch-none select-none"
      // Fits the width, or the height left once the header, status line and tray are placed.
      style={{
        maxWidth: `calc((100dvh - 19rem) * ${(width + 2 * PAD) / (height + 2 * PAD)})`,
      }}
      role="grid"
      aria-label={`${name} board`}
    >
      <defs>
        <pattern id={checks} x={0} y={-30} width={20} height={20} patternUnits="userSpaceOnUse">
          <rect width={20} height={20} fill="#f2f2f2" />
          <rect width={10} height={10} fill="#2b2b2b" />
          <rect x={10} y={10} width={10} height={10} fill="#2b2b2b" />
        </pattern>
        <pattern
          id={stripes}
          width={24}
          height={24}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width={24} height={24} fill="#ffffff" />
          <rect width={12} height={24} fill={HURDLE_RED} />
        </pattern>
      </defs>
      <g ref={groupRef} transform={flipped ? `rotate(180 ${width / 2} ${height / 2})` : undefined}>
        <rect
          x={-PAD}
          y={-PAD}
          width={width + 2 * PAD}
          height={height + 2 * PAD}
          rx={32}
          // The track itself: the grooves between squares show this colour.
          fill="var(--walls-track)"
        />
        {goals.map((seat) => {
          const line = (
            <FinishLine
              width={width}
              checks={checks}
              flag={sharedGoal ? `url(#${checks})` : PAWN_COLORS[seat].fill}
              flagStroke={sharedGoal ? '#2b2b2b' : PAWN_COLORS[seat].stroke}
              cheering={winner !== null && (sharedGoal || winner === seat)}
            />
          );
          return headsUp(seat) ? (
            <g key={seat}>{line}</g>
          ) : (
            <g key={seat} transform={`rotate(180 ${width / 2} ${height / 2})`}>
              {line}
            </g>
          );
        })}
        {Array.from({ length: board.squares }, (_, sq) => {
          const { x, y } = squareCentre(sq);
          const lastPawn = last?.kind === 'pawn' && last.to === sq;
          return (
            <rect
              key={sq}
              x={x - CELL / 2 + GROOVE / 2}
              y={y - CELL / 2 + GROOVE / 2}
              width={CELL - GROOVE}
              height={CELL - GROOVE}
              rx={12}
              // Lanes: every other column a shade lighter.
              fill={board.columnOf(sq) % 2 === 0 ? 'var(--walls-lane)' : 'var(--walls-lane-alt)'}
              stroke={lastPawn ? 'var(--color-tg-hint)' : 'none'}
              strokeWidth={lastPawn ? 6 : 0}
            />
          );
        })}
        {placed.map((wall) => (
          <Hurdle
            key={`${wall.orientation}${wall.at}`}
            geometry={geometry}
            wall={wall}
            tone={isLast(wall) ? 'last' : 'placed'}
            stripes={stripes}
          />
        ))}
        {targets.map((sq) => {
          const { x, y } = squareCentre(sq);
          return (
            <g key={`target-${sq}`}>
              <rect
                x={x - CELL / 2 + GROOVE / 2 + 4}
                y={y - CELL / 2 + GROOVE / 2 + 4}
                width={CELL - GROOVE - 8}
                height={CELL - GROOVE - 8}
                rx={10}
                fill="var(--color-tg-button)"
                fillOpacity={0.15}
                stroke="var(--color-tg-button)"
                strokeOpacity={0.5}
                strokeWidth={3}
                role="button"
                aria-label={`Move to ${notation.squareName(sq)}`}
                className="cursor-pointer"
                onClick={() => onMove(sq)}
              />
              <g
                transform={`translate(${x} ${y})`}
                fill="var(--color-tg-button)"
                pointerEvents="none"
              >
                <g className="walls-steps">
                  <ellipse cx={-10} cy={8} rx={7} ry={11} />
                  <ellipse cx={10} cy={-8} rx={7} ry={11} />
                </g>
              </g>
            </g>
          );
        })}
        {([0, 1] as const).map((seat) => {
          const { x, y } = squareCentre(state.pawns[seat]);
          return (
            <motion.g
              key={`pawn-${seat}`}
              initial={false}
              animate={{ x, y }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              pointerEvents="none"
            >
              <ellipse cx={0} cy={8} rx={28} ry={22} fill="#000000" opacity={0.25} />
              {/* A hop on every move: the key restarts it on each new square. */}
              <motion.g
                key={state.pawns[seat]}
                initial={{ scale: 1 }}
                animate={{ scale: [1, 1.3, 1] }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
              >
                <Runner seat={seat} up={headsUp(seat)} />
              </motion.g>
              {winner === seat && (
                <>
                  <circle
                    r={38}
                    fill="none"
                    stroke="var(--color-tg-button)"
                    strokeWidth={6}
                    className="walls-winner"
                  />
                  <Confetti />
                </>
              )}
            </motion.g>
          );
        })}
        {ghost && (
          <Hurdle
            geometry={geometry}
            wall={ghost}
            tone={ghost.legal ? 'legal' : 'illegal'}
            stripes={stripes}
          />
        )}
        {aim && (
          <circle
            cx={aim.x}
            cy={aim.y}
            r={8 * aim.unitsPerPx}
            fill="none"
            stroke="var(--color-tg-text)"
            strokeWidth={2 * aim.unitsPerPx}
            pointerEvents="none"
          />
        )}
      </g>
    </svg>
  );
}
