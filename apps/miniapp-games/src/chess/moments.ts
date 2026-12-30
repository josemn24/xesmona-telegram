// Chess' own haptics (games/feedback.ts). Pure, so it is tested without a DOM.
import { checkedKing, type State } from '@xesmona/games/chess';
import type { GameFeedback } from '../games/feedback';
import { piecesOf, plyOf } from './squares';

export const CHESS_FEEDBACK: GameFeedback<State> = {
  // Only when the game goes on: a refused move goes back to a position already felt, and the
  // server's answer to a move repeats the one on screen.
  moment: (previous, next) => {
    if (plyOf(next.fen) <= plyOf(previous.fen)) return null;
    if (checkedKing(next)) return 'heavy';
    return piecesOf(next.fen).length < piecesOf(previous.fen).length ? 'medium' : null;
  },
};
