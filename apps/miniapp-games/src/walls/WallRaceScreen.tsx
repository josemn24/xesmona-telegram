// Wall Race in the Mini App: its own chunk, loaded from games/screens.ts. Both pawns race up the
// screen, so nobody's board is turned (docs/games/wall-race.md).
import type { GameLookup } from '@xesmona/games/api';
import { WALL_RACE_VARIANT } from '@xesmona/games/walls';
import { WallsGame } from './WallsGame';

export default function WallRaceScreen({ snapshot }: { snapshot: GameLookup }) {
  return (
    <WallsGame
      lookup={snapshot}
      variant={WALL_RACE_VARIANT}
      name="Wall Race"
      turnForSeat1={false}
    />
  );
}
