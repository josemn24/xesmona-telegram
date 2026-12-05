// Bot opponent (ADR 0005). Pure: the random source is injected so tests are deterministic. The
// bot decides from its own view (ADR 0016), never from the opponent's hidden fleet, so it plays
// by the same information a human has.
import { other, pick, type BotLevel, type Seat } from '../engine';
import {
  CELL_COUNT,
  FLEET,
  SIZE,
  around,
  columnOf,
  onGrid,
  rowOf,
  shipCells,
  type Move,
  type Ship,
  type State,
} from './engine';
import { randomFleet } from './random';
import { sunkIn, viewFor, type FleetView } from './view';

export { BOT_LEVELS, type BotLevel } from '../engine';

/** What the bot knows about the opponent's grid, from its view. */
export interface Knowledge {
  /** Cells not shot yet. */
  untried: number[];
  /** Cells that can't hold an unsunk ship: misses, sunk ships and the water around them. */
  blocked: Set<number>;
  /** Hits on ships that haven't sunk yet. */
  openHits: number[];
  /** The lengths of the ships still afloat. */
  remaining: number[];
}

export function knowledge(view: FleetView, seat: Seat): Knowledge {
  const target = other(seat);
  const shots = view.shots[seat];
  const shot = new Set(shots.map((s) => s.cell));
  const sunk = sunkIn(view, target);
  const sunkCells = new Set(sunk.flatMap(shipCells));
  const blocked = new Set<number>(sunkCells);
  for (const ship of sunk) for (const cell of around(ship)) blocked.add(cell);
  for (const s of shots) if (s.result === 'miss') blocked.add(s.cell);
  const remaining = [...FLEET];
  for (const ship of sunk) {
    const index = remaining.indexOf(ship.length);
    if (index >= 0) remaining.splice(index, 1);
  }
  return {
    untried: Array.from({ length: CELL_COUNT }, (_, cell) => cell).filter(
      (cell) => !shot.has(cell),
    ),
    blocked,
    openHits: shots.filter((s) => s.result !== 'miss' && !sunkCells.has(s.cell)).map((s) => s.cell),
    remaining,
  };
}

/** The cell one step from `cell` in a direction, or undefined off the grid. */
function step(cell: number, dRow: number, dColumn: number): number | undefined {
  const row = rowOf(cell) + dRow;
  const column = columnOf(cell) + dColumn;
  return row >= 0 && row < SIZE && column >= 0 && column < SIZE ? row * SIZE + column : undefined;
}

const DIRECTIONS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
] as const;

/**
 * Where hunt-and-target shoots next to open hits: the untried ends of a line of hits, else the
 * untried neighbours of any hit. Empty when there are no open hits.
 */
export function targets(known: Knowledge): number[] {
  const hits = new Set(known.openHits);
  const open = (cell: number | undefined): cell is number =>
    cell !== undefined &&
    !hits.has(cell) &&
    !known.blocked.has(cell) &&
    known.untried.includes(cell);
  const ends = new Set<number>();
  for (const hit of known.openHits) {
    for (const [dr, dc] of DIRECTIONS) {
      // A line: the hit has another hit behind it; walk forward past the hits.
      if (!hits.has(step(hit, -dr, -dc) ?? -1)) continue;
      let next = step(hit, dr, dc);
      while (next !== undefined && hits.has(next)) next = step(next, dr, dc);
      if (open(next)) ends.add(next);
    }
  }
  if (ends.size > 0) return [...ends];
  const neighbours = new Set<number>();
  for (const hit of known.openHits) {
    for (const [dr, dc] of DIRECTIONS) {
      const next = step(hit, dr, dc);
      if (open(next)) neighbours.add(next);
    }
  }
  return [...neighbours];
}

/** Untried cells that may still hold a ship. */
const huntCells = (known: Knowledge) => known.untried.filter((cell) => !known.blocked.has(cell));

/**
 * For each untried cell, how many placements of the ships still afloat cover it, given what the
 * bot knows. With open hits, only placements through them count, weighted by the hits they
 * cover. Placements that would touch an open hit they don't cover are impossible (ships don't
 * touch), so they don't count either.
 */
export function density(known: Knowledge): number[] {
  const scores = Array<number>(CELL_COUNT).fill(0);
  const untried = new Set(known.untried);
  const hits = new Set(known.openHits);
  for (const length of new Set(known.remaining)) {
    for (let cell = 0; cell < CELL_COUNT; cell++) {
      for (const vertical of [false, true]) {
        const ship: Ship = { cell, length, vertical };
        if (!onGrid(ship)) continue;
        const cells = shipCells(ship);
        if (cells.some((c) => known.blocked.has(c) || (!untried.has(c) && !hits.has(c)))) continue;
        const covered = cells.filter((c) => hits.has(c)).length;
        if (known.openHits.length > 0) {
          if (covered === 0) continue;
          const near = new Set(around(ship));
          if (known.openHits.some((hit) => near.has(hit))) continue;
        }
        const weight = known.openHits.length > 0 ? covered * covered : 1;
        for (const c of cells) if (untried.has(c)) scores[c] = (scores[c] ?? 0) + weight;
      }
    }
  }
  return scores;
}

function hunt(known: Knowledge, rng: () => number): number {
  const cells = huntCells(known);
  return pick(cells.length > 0 ? cells : known.untried, rng);
}

function normal(known: Knowledge, rng: () => number): number {
  const next = targets(known);
  return next.length > 0 ? pick(next, rng) : hunt(known, rng);
}

function hard(known: Knowledge, rng: () => number): number {
  const scores = density(known);
  const best = Math.max(...known.untried.map((cell) => scores[cell] ?? 0));
  if (best <= 0) return normal(known, rng);
  return pick(
    known.untried.filter((cell) => scores[cell] === best),
    rng,
  );
}

/**
 * The bot's move for `seat`: a random fleet during setup, then a shot. Easy shoots at random,
 * Normal hunts and targets, Hard shoots where the remaining ships most likely are.
 */
export function chooseMove(
  state: State,
  seat: Seat,
  level: BotLevel,
  rng: () => number = Math.random,
): Move {
  if (state.fleets[seat] === null) return { fleet: randomFleet(rng) };
  const known = knowledge(viewFor(state, seat), seat);
  switch (level) {
    case 'easy':
      return { shot: pick(known.untried, rng) };
    case 'normal':
      return { shot: normal(known, rng) };
    case 'hard':
      return { shot: hard(known, rng) };
  }
}
