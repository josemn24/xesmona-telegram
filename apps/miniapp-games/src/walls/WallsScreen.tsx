// Walls in the Mini App: its own chunk, loaded from games/screens.ts. Seat 1 sees the board
// turned 180°, so each player's pawn starts at the bottom.
import type { GameLookup } from '@xesmona/games/api';
import { WALLS_VARIANT } from '@xesmona/games/walls';
import { WallsGame } from './WallsGame';

export default function WallsScreen({ snapshot }: { snapshot: GameLookup }) {
  return <WallsGame lookup={snapshot} variant={WALLS_VARIANT} name="Walls" turnForSeat1 />;
}
