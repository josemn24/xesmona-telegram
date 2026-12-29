# Video capture

Records short clips of the games and of the tournament site for the
[tournament's invitation video](../../docs/tournament/video/README.md): vertical, 1080×1920, 60
frames per second. It runs only on a developer's machine and is never deployed.

```bash
pnpm --filter @xesmona/video-capture record                  # every clip
pnpm --filter @xesmona/video-capture record four-in-a-row    # one clip
```

The clips go to `out/`, which git ignores. It needs `ffmpeg` and Playwright's Chromium
(`pnpm --filter @xesmona/video-capture exec playwright install chromium-headless-shell`).

| Clip             | What happens                                                                      |
| ---------------- | --------------------------------------------------------------------------------- |
| `four-in-a-row`  | A double threat, the opponent's block, and the winning diagonal                   |
| `cap-football`   | A full-power shot, the ball off the last defender, and the equaliser              |
| `walls`          | A wall sends the opponent from 3 steps away to 16                                 |
| `wall-race`      | A wall stops the opponent, then a jump over them wins                             |
| `dots-and-boxes` | From 2–5 down to 7–5 with four lines in a row                                     |
| `sink-the-fleet` | Hit, hit and sunk: the opponent's longest ship                                    |
| `clocks`         | Both clocks in their last seconds: the opponent thinks too long and loses on time |
| `ready-lobby`    | Both players tap Ready, the 3-second countdown, and the first clock starts        |
| `standings`      | The site's table: players move up and down over the six rounds                    |
| `bracket`        | The site's bracket: the losers go out one by one, down to the champion            |

## The drag test

Shooting in Cap Football, Cap Sumo and Cap Golf is also tested here, because this app already runs the real Mini App in a
browser: from the finger to the move the server gets, and what the player sees and feels on the way
([plan](../../docs/plans/cap-football-safety-net.md)).
It needs a browser, so neither `pnpm check` nor CI runs it. Run it in both browsers before merging a
change to how a cap is pulled: `slingshot/`, `caps/Pitch.tsx`, `caps/aim.ts`, `cap-sumo/Platform.tsx`,
`cap-golf/Course.tsx` or `cap-golf/aim.ts` in the Mini App.

```bash
pnpm --filter @xesmona/video-capture test:drag
DRAG_BROWSER=webkit pnpm --filter @xesmona/video-capture test:drag   # the engine of iPhones
```

WebKit needs `playwright install webkit` once, and skips the three tests that use a real touch.

## The Lab

`pnpm --filter @xesmona/video-capture lab` serves the Mini App to this machine and to phones on the same Wi-Fi, on port
5195, with a Cap Golf match between two of them: open the address it prints on each phone and choose a colour. One person
can also play against a simple computer opponent (`src/lab-rival.ts`), which is not the game's bot. The match
is in memory (`src/lab.ts`), with no Telegram, bot or database, and anyone on the network can play it. The other caps
games' boards for one device are there too, at `/apps/games/?sumoLab=1` and `?capsLab=1`.

## How it works

- **The real Mini App,** from its own Vite dev server on port 5190, with its development mock of
  Telegram.
- **A stand-in backend** (`src/backend.ts`) answers the games API and Realtime inside the browser,
  with the real engines. No server, database, bot or token, and any other host is blocked.
- **Virtual time** (`src/virtual-time.js`) replaces the page's clocks, timers and animations. The
  recorder moves the page one frame, takes a picture and goes on, so clips are smooth however slow
  the machine is.
- **Scenarios** (`src/scenarios/`) start in a prepared position and say what the finger and the
  opponent do. Names are made up. A recording fails if the match doesn't end as planned.

### The site's clips

The tournament site's table and bracket don't move, so `site/` is a page made only for recording
(port 5191): the site's real components and rules, with animations of its own, and without the
sections that don't fit. Its made-up league and results are in `site/scenes.ts`; it shows no dates
or games, because they aren't decided.

To add a match, write its scenario, add it to `SCENARIOS` in `src/record.ts` and test its moves in
`src/scenarios/scenarios.test.ts`. For a competitive game, give the match `clocks` and call
`stage.startClock()`, or `lobby` too to start in the ready lobby. Sink the Fleet's setup and Cap Football's goals on time
aren't supported yet.
