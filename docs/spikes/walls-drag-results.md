# Phase 4 step A: Walls drag spike — results

Manual tests of dragging a wall over a 9×9 board inside Telegram's webviews, before Walls is
built ([plans/phase-4-walls.md](../plans/phase-4-walls.md), step A). The spike screen lived on
the unmerged branch `spike/walls-drag` (`apps/miniapp-games/src/spike/`). It has an on-screen
event log, so every result below can be read on the device. These results feed the "Placing
walls" section of [games/walls.md](../games/walls.md).

Questions:

1. Do `setPointerCapture` and `pointercancel` behave in each webview?
2. Does a drag ever close or scroll the Mini App, with vertical swipes disabled?
3. Is a 40 px ghost offset right for a thumb?

## Setup

- [x] Test bot token in `.env`, `BOT_MODE=polling`
- [x] `pnpm dev` (or just the Mini App: `pnpm --filter @xesmona/miniapp-games dev`; the spike
      makes no API calls)
- [x] `cloudflared tunnel --url http://localhost:5173`; BotFather `/myapps` → test bot's Mini App
      URL → `https://<tunnel>/apps/games/`
- [x] Open `https://t.me/<testbot>/<app>?startapp=spike` on each device

Date: 2026-12-04 · Telegram clients/versions: iOS (Bot API 9.6, iPhone, viewport 742 px
expanded), Telegram for macOS, Telegram Desktop on macOS. Not tested: Android and Telegram
Desktop on Windows (no device).

## How to run each check

- **Capture:** drag each piece from the tray onto the board and back off. The log's `down`
  line must say `capture=true`. The `pointercancel` and `lostpointercapture` counters must stay
  at 0.
- **Scroll / close:** with the Mini App compact (half sheet), then expanded, drag fast and
  straight down from the tray, then fast up from the board's top row. The Mini App must not
  close or move. Tap **Clear log** first. The `dragScroll`, `visibilitychange` and `viewport`
  counters must stay at 0. `pageScroll` (scrolling the page to read the log) is expected.
- **Offset:** place walls at 0, 24, 40 and 56 px. Pick the offset where the ghost stays visible
  above the thumb and still lands where you mean it to. Try the edges and corners (row 0,
  column 7) too.
- **Seat 1 view:** turn it on and place a few walls. The ghost must follow the thumb on the
  turned board (the grey dot marks row 0).
- **Haptics:** a light tick on each new anchor, a medium tap on a drop, an error buzz on an
  illegal drop (cross an existing wall) or a drop off the board.

## Results

| Check                              | iOS | Android | macOS | Desktop | Notes                                                                  |
| ---------------------------------- | --- | ------- | ----- | ------- | ---------------------------------------------------------------------- |
| `capture=true` on down             | ✅  | —       | ✅    | ✅      |                                                                        |
| No `pointercancel` mid-drag        | ✅  | —       | ✅    | ✅      |                                                                        |
| No scroll/close, compact sheet     | ✅  | —       | ✅    | ✅      |                                                                        |
| No scroll/close, expanded          | ✅  | —       | ✅    | ✅      | iOS: `dragScroll=0`, `visibilitychange=0`, `viewport=0` over 288 moves |
| Fast drag down from the tray       | ✅  | —       | ✅    | ✅      |                                                                        |
| Edges and corners reachable        | ✅  | —       | ✅    | ✅      | iOS: anchors 0 (r0 c0) and 56 (r7 c0) placed                           |
| Seat 1 view snaps correctly        | ✅  | —       | ✅    | ✅      |                                                                        |
| Haptics felt (tick / drop / error) | ✅  | —       | n/a   | n/a     |                                                                        |
| Preferred ghost offset (px)        | 40  | —       | 40    | 40      |                                                                        |

Checked in the local browser (2026-12-04, Chromium in the Claude desktop app, mouse):

- all 64 anchors snap correctly, in the normal view and in the seat 1 view
- a crossing wall shows a red ghost and is refused on drop
- a drop off the board cancels
- a synthetic `pointercancel` cancels the drag and is counted

This only checks the spike's own logic. It doesn't stand in for the device checks.

Notes:

- iOS, first run: `lostpointercapture=0` and `pointercancel=0`, but the log counted every page
  scroll, so the scroll check was inconclusive. The counter was split into `dragScroll` and
  `pageScroll`.
- iOS, second run (seat 1 view on, 288 pointer moves): every `down` had `capture=true`, all
  problem counters stayed at 0, an illegal crossing wall was refused, and corner anchors were
  reachable.
- macOS (Telegram for macOS) and Desktop (Telegram Desktop on macOS): same results as iOS,
  with the mouse. Haptics don't apply.
- Android and Windows: not tested, no device. `—` in the table.
- On iOS the spike page is taller than the expanded viewport (742 px), so the board's top row
  sits under Telegram's header after the page is scrolled. The real Walls screen must fit the
  viewport without page scroll.

## Conclusions

1. **Pointer events work as planned** on every client tested: `setPointerCapture` holds for the
   whole drag and no webview sent `pointercancel` or dropped the capture. No fallback (such as
   tap to place) is needed.
2. **A drag neither scrolls nor closes the Mini App**, compact or expanded, with
   `touch-action: none` on the board and tray and vertical swipes disabled.
3. **40 px is the right ghost offset** for a thumb on iOS, and works with the mouse too.
4. The interaction in [walls.md](../games/walls.md) stands as written. One addition for the
   real screen: it must fit the viewport without page scroll (on iOS the expanded viewport was
   742 px).
5. **Known gap:** Android and Telegram Desktop on Windows weren't tested (no device). Android's
   webview is Chromium, like the local browser check, so pointer capture is likely fine; check
   it when a device is available, before or after Walls ships.
