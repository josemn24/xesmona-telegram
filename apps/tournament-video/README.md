# Tournament videos

Edits the [tournament's invitation video](../../docs/tournament/video/README.md) in code, with
[Remotion](https://www.remotion.dev): vertical, 1080×1920, 30 frames per second. What it says and
shows comes from the [script](../../docs/tournament/video/script.md). It runs only on a developer's
machine and is never deployed.

```bash
pnpm --filter @xesmona/tournament-video studio    # preview with a timeline, on port 5192
pnpm --filter @xesmona/tournament-video render    # the final video: out/invitation.mp4
pnpm --filter @xesmona/tournament-video draft     # small and quick, with the guide: out/draft.mp4
```

The same project makes a second video, about the
[competitive mode](../../docs/tournament/video/competitive/script.md), with `render:competitive` and
`draft:competitive`. It also needs the organiser's phone recording in
`recordings/activate-mode.mp4`, which git ignores: 1080 pixels wide, 30 frames per second, no sound.
Its voice files are `competitive-01` to `competitive-10`.

It needs `ffmpeg` and the clips of [`apps/video-capture`](../video-capture/README.md), recorded
first with `pnpm --filter @xesmona/video-capture record`.

Remotion is free for individuals and for companies of up to 3 people
([license](https://www.remotion.dev/license)).

## The voice

Save each line in `voice/` (`.mp3`, `.wav` or `.m4a`), which git ignores, with these names:

| Files                      | Lines                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------- |
| `take-01` … `take-12`      | One per take, except the three below                                                   |
| `take-03-1` to `take-03-5` | "Muros", "barcos", "chapas", "cuatro en raya…" and "Seis juegos, y todos en Telegram." |
| `take-07-1`, `take-07-2`   | "Solo te pedimos una cosa:" and "compromiso."                                          |
| `take-12-1`, `take-12-2`   | "Si puedes dedicarle…: el tuyo." and "¿Te apuntas?"                                    |

Then run `studio`, `draft` or `render` again: each gathers the files first and says which lines are
missing, which takes got longer and which names in take 3 start late. A missing line is silent, and
the guide of the `draft` composition shows its text while it would be said.

## The sound effects

They go in `sounds/`, which git ignores too: `seal-break` (takes 2 and 3), `ticking` (6 and 9) and
`stamp` (8 and the end). They were generated with ElevenLabs (`eleven_text_to_sound_v3`); the files as
generated are in `sounds/originals/`. Each file must start right on its hit, because the takes place it
there. Take 7 has none: the ticking stops and only the voice is left. A missing one is silent.

## The music

Optional: save it as `sounds/music.mp3` (or `.wav`, `.m4a`), from a copy you have the right to use; git
ignores it. `src/music.ts` says which second of the song the video starts at (`MUSIC_START`) and how loud
it is: low under the voice, a little higher between lines, silent in take 7 and highest at the end.
Without the file there is no music.

## How it works

- **`scripts/assets.ts`** gathers everything in `public/`, which is generated and ignored by git: the
  font, the keyframes, the props cut out of their sheet, the clips, the voice and the sound effects. It measures the clips and
  the voice into `public/media.json`.
- **`src/timeline.ts`** has the lines, the length of each take and the cuts of take 3. A take lasts
  what the storyboard says, or longer if its voice needs it; the rest of the video moves along.
- **`src/takes/`** has the picture of each take, and `src/invitation.tsx` puts them in order.
- **`src/components/`** has what they share: drawings with a slow zoom, clips in a gold frame,
  captions and snow.
- **Four compositions:** `invitation` and `competitive` are the videos; `draft` and
  `competitive-draft` are the same with the guide (take, second and missing lines).
- **`src/video.tsx`** plays the takes of either video; `src/competitive-script.ts`,
  `src/competitive.tsx` and `src/takes/competitive.tsx` are the second one's.

Two things are placed by hand over the drawings, in % of the picture: the calendar's days
(`src/takes/calendar.tsx`) and the centre of the clock (`src/takes/clock.tsx`). If a keyframe
changes, check them.
