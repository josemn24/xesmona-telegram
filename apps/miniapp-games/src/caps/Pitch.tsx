import { panels, type Skin } from './roll';
import { guideGeometry, type GuideSettings } from './guide';
import { memo, useId, useRef, useState, type PointerEvent } from 'react';
import {
  BALL,
  CAP,
  GOAL_LEFT,
  GOAL_RIGHT,
  MAX_SHOT,
  POST,
  POSTS,
  TEAM,
  mirror,
  type Move,
  type Point,
  type Position,
} from '@xesmona/games/caps';
import type { Seat } from '@xesmona/games';
import {
  aim,
  powerLabel,
  type PowerSettings,
  DEFAULT_POWER,
  DEFAULT_PULL,
  DEFAULT_TOUCH,
  EDGE_GUTTER,
  edgeZoom,
  firstContact,
  pick,
  type Zoom,
} from './aim';
import { tap } from '../telegram';
import './pitch.css';

export const colours = ['#3099ff', '#ff8a36'] as const;

// The drawing: the pitch (0–600 × 0–1000), the lawn's 16-unit apron on the sides, which reaches the
// screen edges, and the goals' depth above and below.
const VIEW = { x: -16, y: -50, width: 632, height: 1100 };

/**
 * The gradients and patterns the pitch and its pieces use. Their ids are document-wide, so a page
 * with several drawings (the formation cards) mounts them once with `PitchDefs`.
 */
const Defs = memo(function Defs() {
  return (
    <defs>
      <linearGradient id="lawn" x2="0" y2="1">
        <stop stopColor="#0d503d" />
        <stop offset=".46" stopColor="#16845e" />
        <stop offset="1" stopColor="#0b5444" />
      </linearGradient>
      <pattern id="bands" width="600" height="200" patternUnits="userSpaceOnUse">
        <rect width="600" height="100" fill="#d2ffe3" opacity=".062" />
      </pattern>
      <pattern id="mesh" width="13" height="13" patternUnits="userSpaceOnUse">
        <path d="M0 0L13 13M13 0L0 13" stroke="#dcfff6" strokeWidth="1.5" opacity=".55" />
      </pattern>
      <radialGradient id="turf">
        <stop offset=".3" stopColor="#afead1" stopOpacity=".04" />
        <stop offset="1" stopColor="#001a15" stopOpacity=".26" />
      </radialGradient>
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
      <radialGradient id="leather" cx=".35" cy=".29" r=".72">
        <stop stopColor="#fff" />
        <stop offset=".65" stopColor="#f7fcff" />
        <stop offset="1" stopColor="#a4bdc4" />
      </radialGradient>
    </defs>
  );
});

/** The definitions alone, in an invisible SVG, for drawings drawn with `defs={false}`. */
export function PitchDefs() {
  // Not `display: none`: some browsers then drop the gradients it defines.
  return (
    <svg width="0" height="0" aria-hidden className="absolute">
      <Defs />
    </svg>
  );
}

/** The lawn, the lines and the goals, in pitch units; with its own definitions by default. */
export const Field = memo(function Field({ defs = true }: { defs?: boolean }) {
  return (
    <>
      {defs && <Defs />}
      <rect x="-16" y="-16" width="632" height="1032" rx="19" fill="url(#lawn)" />
      <rect width="600" height="1000" fill="url(#bands)" />
      <rect x="-16" y="-16" width="632" height="1032" rx="19" fill="url(#turf)" />
      <g fill="none" stroke="#e0fff2" opacity=".71" strokeWidth="3.3">
        <path d="M0 0H600V1000H0Z M0 500H600" />
        <circle cx="300" cy="500" r="95" />
        <circle cx="300" cy="500" r="5" fill="#f3fff7" />
        {[0, 180].map((angle) => (
          <g key={angle} transform={`rotate(${angle} 300 500)`}>
            <path d="M96 0V167H504V0 M179 0V75H421V0 M233 167Q300 239 367 167 M0 27A27 27 0 0 0 27 0 M573 0A27 27 0 0 0 600 27" />
            <circle cx="300" cy="120" r="4" fill="#fff" />
            <path
              d="M200 0V-40Q200 -49 211 -49H389Q400 -49 400 -40V0"
              fill="#0c2e30"
              strokeWidth="5"
            />
            <rect
              x={GOAL_LEFT}
              y="-48"
              width={GOAL_RIGHT - GOAL_LEFT}
              height="48"
              fill="url(#mesh)"
              stroke="none"
            />
          </g>
        ))}
      </g>
      {POSTS.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={POST}
          fill="#fcfffa"
          stroke="#7ea69f"
          strokeWidth="2"
        />
      ))}
    </>
  );
});

/** One cap in a seat's colours, centred on the origin. */
export const Token = memo(function Token({ seat }: { seat: Seat }) {
  return (
    <>
      <circle r={CAP + 1} cy="5" fill="#001b21" opacity=".55" />
      <circle r={CAP} fill="url(#rim)" stroke="#062e3d" strokeWidth="2" />
      <circle r="29" stroke="#163252" strokeWidth="4" strokeDasharray="2.2 4.3" opacity=".45" />
      <circle
        r="25.8"
        fill={seat === 0 ? 'url(#blue)' : 'url(#amber)'}
        stroke={seat === 0 ? '#103890' : '#a64219'}
        strokeWidth="2.2"
      />
      <path d="M-19 -9Q0 -30 19 -9Q0 -16 -19 -9" fill="#fff" opacity=".28" />
      {seat === 0 ? (
        <path d="M-13 12L-3 -12H4L-6 12ZM-2 12L8 -12H15L5 12Z" fill="#fff" />
      ) : (
        <path d="M0 -15L14 0L0 15L-14 0ZM0 -6L-5 0L0 6L5 0Z" fillRule="evenodd" fill="#fff" />
      )}
    </>
  );
});

const Football = memo(function Football({ skin }: { skin: Skin | undefined }) {
  return (
    <>
      <circle cy="3" r={BALL + 1} fill="#001b21" opacity=".52" />
      <circle r={BALL} fill="url(#leather)" stroke="#122432" strokeWidth="1.6" />
      {skin ? (
        <path d={panels(skin)} fill="#17283c" />
      ) : (
        <>
          <path d="M0 -7L7 -2L4 6H-4L-7 -2Z" fill="#17283c" />
          {[0, 72, 144, 216, 288].map((a) => (
            <path
              key={a}
              transform={`rotate(${a})`}
              fill="#162435"
              d="M-.7 -6V-13L-5 -16Q0 -18 5 -16L.7 -13V-6Z"
            />
          ))}
        </>
      )}
    </>
  );
});

function Guide({
  settings,
  board,
  index,
  move,
  limit,
}: {
  board: Position;
  index: number;
  move: Move;
  limit: number;
  settings: GuideSettings | undefined;
}) {
  const origin = board.caps[index]!;
  const id = useId();
  const contact = firstContact(board, index, move);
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
          r={CAP}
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

function PowerBadge({
  origin,
  move,
  label,
  flipped,
}: {
  origin: Point;
  move: Move;
  label: string;
  flipped: boolean;
}) {
  // Put the badge beside the shot axis, away from both the arrow and the finger.
  const length = Math.hypot(move.dx, move.dy);
  const x = (-move.dy / length) * 117,
    y = (move.dx / length) * 117;
  const side = (300 - origin.x) * x + (500 - origin.y) * y >= 0 ? 1 : -1;
  const cx = Math.max(54, Math.min(546, origin.x + side * x));
  const cy = Math.max(0, Math.min(1000, origin.y + side * y));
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

interface Drag {
  capped: boolean;
  notified: boolean;
  id: number;
  cap: number;
  /** Where the pointer touched down, in CSS pixels on screen. */
  screen: Point;
  seat: Seat;
  board: Position;
  move: Move | null;
}
interface Props {
  guide?: GuideSettings | undefined;
  powerSettings?: PowerSettings | undefined;
  skin?: Skin | undefined;
  board: Position;
  flipped: boolean;
  player: Seat | null;
  onShoot?: (move: Move) => void;
  goal?: Seat | null;
  /** The banner while `goal` is set: "GOAL!", or "TIME!" for a goal from a timeout (ADR 0024). */
  banner?: 'goal' | 'time';
  highlight?: number | undefined;
  limit?: number;
  pull?: number;
  touch?: number;
  /** Told the edge zoom of each drag (the Lab shows it). */
  onZoom?: (zoom: Zoom | null) => void;
}

export function Pitch({
  guide,
  powerSettings = DEFAULT_POWER,
  skin,
  board,
  flipped,
  player,
  onShoot,
  goal = null,
  banner = 'goal',
  highlight,
  limit = MAX_SHOT,
  pull = DEFAULT_PULL,
  touch = DEFAULT_TOUCH,
  onZoom,
}: Props) {
  const pitch = useRef<SVGSVGElement>(null);
  const active = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<Drag | null>(null);
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const drag = preview?.board === board && preview.seat === player ? preview : null;
  const { variant, fixed, buzz } = powerSettings;
  const label = drag?.move && powerLabel(variant, drag.move, limit, drag.capped);
  const index = drag ? drag.cap + drag.seat * TEAM : -1;

  // Rereads the rectangle each time: during an edge zoom it is the transformed one.
  function at(e: PointerEvent) {
    const rect = pitch.current!.getBoundingClientRect();
    const scale = rect.width / VIEW.width;
    const point = {
      x: (e.clientX - rect.left) / scale + VIEW.x,
      y: (e.clientY - rect.top) / scale + VIEW.y,
    };
    return { p: flipped ? mirror(point) : point, scale };
  }
  function zoomFor(cap: Point, scale: number) {
    const rect = pitch.current!.getBoundingClientRect();
    const shown = flipped ? mirror(cap) : cap;
    const centre = {
      x: rect.left + (shown.x - VIEW.x) * scale,
      y: rect.top + (shown.y - VIEW.y) * scale,
    };
    const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
    // Keep the previous zoom limit for short lab pulls.
    return edgeZoom(centre, rect, viewport, pull + EDGE_GUTTER, pull <= 48 ? 0.85 : undefined);
  }
  function setZoomTo(next: Zoom | null) {
    setZoom(next);
    onZoom?.(next);
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!onShoot || player === null || active.current || e.button !== 0 || !e.isPrimary) return;
    const { p, scale } = at(e);
    const cap = pick(board, player, p, scale, touch);
    if (cap === null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const screen = { x: e.clientX, y: e.clientY };
    active.current = {
      id: e.pointerId,
      cap,
      screen,
      seat: player,
      board,
      move: null,
      capped: false,
      notified: false,
    };
    setPreview(active.current);
    setZoomTo(zoomFor(board.caps[cap + TEAM * player]!, scale));
  }
  function cancel(e: PointerEvent) {
    if (active.current?.id !== e.pointerId) return;
    active.current = null;
    setPreview(null);
    setZoomTo(null);
  }
  function update(e: PointerEvent, release = false) {
    const current = active.current;
    if (!current || current.id !== e.pointerId) return;
    if (current.board !== board || current.seat !== player || !onShoot) return cancel(e);
    const { p, scale } = at(e);
    const shot = aim(
      current.cap,
      board.caps[current.cap + TEAM * player]!,
      Math.hypot(e.clientX - current.screen.x, e.clientY - current.screen.y),
      p,
      scale,
      pull,
      limit,
      fixed,
      powerSettings.exponent,
    );
    const move = shot?.move ?? null;
    if (!release) {
      if (shot?.capped && limit < MAX_SHOT && !current.notified && buzz) {
        tap();
        active.current = { ...current, notified: true };
      }
      setPreview({ ...current, move, capped: !!shot?.capped });
      return;
    }
    cancel(e);
    if (move) onShoot(move);
  }
  return (
    <div
      className="caps-stadium"
      onPointerDown={down}
      onPointerMove={(e) => update(e)}
      onPointerUp={(e) => update(e, true)}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg
        ref={pitch}
        viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
        className="caps-field"
        style={
          drag && zoom
            ? { transform: `scale(${zoom.scale})`, transformOrigin: `${zoom.x}px ${zoom.y}px` }
            : undefined
        }
        role="img"
        aria-label={
          highlight === undefined
            ? 'Cap Football pitch. Pull back a cap and release to shoot.'
            : 'Cap Football pitch. The bot is about to shoot.'
        }
      >
        <Field />
        <g transform={flipped ? 'rotate(180 300 500)' : undefined}>
          {drag?.move && (
            <Guide
              settings={guide}
              board={board}
              index={index}
              move={drag.move}
              limit={variant === 'original' ? limit : MAX_SHOT}
            />
          )}
          {board.caps.map(({ x, y }, i) => {
            const seat = i < TEAM ? 0 : 1;
            return (
              <g key={i} transform={`translate(${x} ${y})`} data-cap={i}>
                {highlight === i ? (
                  <g data-bot-highlight="">
                    <circle r="53" fill="#ffe1aa" opacity=".2" />
                    <circle r="42" stroke="#fff" strokeWidth="5" fill="#fffae5" fillOpacity=".29" />
                  </g>
                ) : index === i ? (
                  <circle r="41" fill="#b9ffeb" fillOpacity=".38" stroke="#fff" strokeWidth="4" />
                ) : seat === player && onShoot ? (
                  <circle
                    className="caps-ready"
                    r="37"
                    fill="none"
                    stroke="#dcffef"
                    strokeWidth="2.5"
                  />
                ) : null}
                <Token seat={seat} />
              </g>
            );
          })}
          <g transform={`translate(${board.ball.x} ${board.ball.y})`}>
            <Football skin={skin} />
          </g>
          {label && drag?.move && (
            <PowerBadge
              origin={board.caps[index]!}
              move={drag.move}
              label={label}
              flipped={flipped}
            />
          )}
        </g>
      </svg>
      {goal !== null && (
        <div className="caps-goal" role="status">
          <span style={{ borderColor: colours[goal] }}>
            {banner === 'time' ? 'TIME!' : 'GOAL!'}
          </span>
        </div>
      )}
      {drag && (
        <div
          className={variant === 'original' ? 'caps-power' : 'sr-only'}
          role="meter"
          aria-label="Shot power"
          aria-valuenow={drag.move ? Math.round(Math.hypot(drag.move.dx, drag.move.dy) / 10) : 0}
        >
          <div
            style={{ width: `${drag.move ? Math.hypot(drag.move.dx, drag.move.dy) / 10 : 0}%` }}
          />
        </div>
      )}
    </div>
  );
}
