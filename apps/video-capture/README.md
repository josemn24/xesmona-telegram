# Video capture

Records short clips of the games for the
[tournament's invitation video](../../docs/tournament/video/README.md): vertical, 1080×1920, 60
frames per second. It runs only on a developer's machine and is never deployed.

```bash
pnpm --filter @xesmona/video-capture record                  # every clip
pnpm --filter @xesmona/video-capture record four-in-a-row    # one clip
```

The clips go to `out/`, which git ignores. It needs `ffmpeg` and Playwright's Chromium
(`pnpm --filter @xesmona/video-capture exec playwright install chromium-headless-shell`).

| Clip             | What happens                                                         |
| ---------------- | -------------------------------------------------------------------- |
| `four-in-a-row`  | A double threat, the opponent's block, and the winning diagonal      |
| `cap-football`   | A full-power shot, the ball off the last defender, and the equaliser |
| `walls`          | A wall sends the opponent from 3 steps away to 16                    |
| `wall-race`      | A wall stops the opponent, then a jump over them wins                |
| `dots-and-boxes` | From 2–5 down to 7–5 with four lines in a row                        |
| `sink-the-fleet` | Hit, hit and sunk: the opponent's longest ship                       |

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

To add a clip, write its scenario, add it to `SCENARIOS` in `src/record.ts` and test its moves in
`src/scenarios/scenarios.test.ts`. Competitive clocks and per-seat setups aren't supported yet.
