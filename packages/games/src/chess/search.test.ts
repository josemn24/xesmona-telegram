import { describe, expect, it } from 'vitest';
import { applyMove, ending, legalMoves, stateAt, type BoardMove, type State } from './engine';
import { HARD_MIN_DEPTH, searchMove } from './search';

const FIRST = () => 0;
const text = ({ from, to, promotion }: BoardMove) => `${from}${to}${promotion ?? ''}`;
const stateOf = (fen: string | State) => (typeof fen === 'string' ? stateAt(fen) : fen);

/** The move at a fixed depth, so results don't depend on the machine's speed. */
const search = (position: string | State, maxDepth: number) =>
  searchMove(stateOf(position), { maxDepth, rng: FIRST });

function play(state: State, move: BoardMove): State {
  const result = applyMove(state, state.turn, move);
  if (!result.ok) throw new Error(`${text(move)}: ${result.reason}`);
  return result.state;
}

/** Both sides play the search at `depth`: how many moves until the game ends, and how. */
function playOut(position: string, depth: number, plies: number) {
  let state = stateAt(position);
  for (let ply = 0; ply <= plies; ply++) {
    const end = ending(state);
    if (end) return { ply, ...end };
    state = play(state, search(state, depth));
  }
  return null;
}

describe('chess Hard search', () => {
  it('finds mates in two and three moves', () => {
    // Ra6 gives up the rook: bxa6 b7 mate, or any bishop move and Rxa7 mate.
    expect(text(search('kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1', 4))).toBe('a1a6');
    const three = playOut('8/6k1/8/8/8/8/R7/1R4K1 w - - 0 1', 6, 5);
    expect(three).toEqual({ ply: 5, reason: 'checkmate', winner: 0 });
  });

  it('stops a mate in two', () => {
    // Black threatens Rb2 and Ra1. Every other move of White loses to it: h3, h4, Kf1 and Kh1.
    const move = text(search('1r4k1/8/8/8/r7/8/7P/6K1 w - - 0 9', 4));
    expect(['g1g2', 'g1f2']).toContain(move);
  });

  it('forks a king and a rook, and leaves a pawn that costs a mate', () => {
    expect(text(search('r3k3/8/8/3N4/8/8/P7/4K3 w - - 0 9', 3))).toBe('d5c7');
    expect(text(search('3r2k1/5ppp/p7/8/8/8/R4PPP/6K1 w - - 0 9', 3))).not.toBe('a2a6');
  });

  it('mates a lone king with a queen or with a rook', () => {
    expect(playOut('8/8/8/3k4/8/8/8/KQ6 w - - 0 1', 4, 80)).toMatchObject({ winner: 0 });
    expect(playOut('8/8/8/3k4/8/8/8/KR6 w - - 0 1', 5, 98)).toMatchObject({ winner: 0 });
  }, 60_000);

  it('promotes without stalemate', () => {
    expect(text(search('8/5P1k/8/6K1/8/8/8/8 w - - 0 1', 4))).not.toBe('f7f8q');
  });

  it('avoids the third repetition when it wins, and takes it when it loses', () => {
    /** `state` as if the position after `move` had been there twice. */
    const seenTwice = (state: State, move: BoardMove): State => {
      const seen = play(state, move).positions.at(-1)!;
      return { ...state, positions: [seen, seen, ...state.positions] };
    };
    const winning = stateAt('8/8/8/3k4/8/8/8/KQ6 w - - 8 40');
    const favourite = search(winning, 3);
    expect(ending(play(seenTwice(winning, favourite), favourite))?.reason).toBe('repetition');
    const other = search(seenTwice(winning, favourite), 3);
    expect(text(other)).not.toBe(text(favourite));

    const losing = stateAt('8/8/8/3k4/8/8/8/KQ6 b - - 8 40');
    for (const move of legalMoves(losing)) {
      expect(text(search(seenTwice(losing, move), 3))).toBe(text(move));
    }
  });

  it('mates rather than draw on the last of the 50 moves', () => {
    expect(text(search('7k/8/6K1/8/8/8/8/R7 w - - 99 80', 3))).toBe('a1a8');
  });

  it('finishes the shallowest depth when the time is up, and nothing deeper', () => {
    const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 9';
    const state = stateAt(fen);
    const late = searchMove(state, { maxDepth: 20, deadline: 0, now: () => 1, rng: FIRST });
    expect(late).toEqual(search(state, HARD_MIN_DEPTH));
    expect(state).toEqual(stateAt(fen));
  });

  it('stops in the middle of a depth, with the board in one piece', () => {
    let clock = 0;
    const state = stateAt('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 9');
    const move = searchMove(state, { maxDepth: 20, deadline: 20, now: () => clock++, rng: FIRST });
    expect(applyMove(state, 0, move).ok).toBe(true);
  });
});
