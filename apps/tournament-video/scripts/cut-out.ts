// Cuts one prop out of the props sheet, whose background is a plain pale blue. Keying the colour
// everywhere would also make holes in the parchment and the white fur, so the background is
// flooded from the edges instead, and the ink outline stops it.
import { execFileSync } from 'node:child_process';

export interface Prop {
  /** Where the prop is in the sheet, in pixels. */
  crop: { x: number; y: number; width: number; height: number };
  /** Points of background closed in by the prop (a handle's hole), in pixels of the crop. */
  holes?: readonly (readonly [number, number])[];
}

const MAX_BUFFER = 64 * 1024 * 1024;

export function cutOut(sheet: string, { crop, holes = [] }: Prop, target: string): void {
  const { width, height, x, y } = crop;
  const pixels = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', sheet, '-vf', `crop=${width}:${height}:${x}:${y}`].concat([
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-',
    ]),
    { maxBuffer: MAX_BUFFER },
  );

  // The background and the soft shadows on it are clearly bluer than red.
  const isBackground = (i: number) => pixels[i * 4 + 2]! - pixels[i * 4]! > 14;
  const neighbours = (i: number) => {
    const column = i % width;
    const near = [i - width, i + width].filter((n) => n >= 0 && n < width * height);
    if (column > 0) near.push(i - 1);
    if (column < width - 1) near.push(i + 1);
    return near;
  };
  const flood = (seeds: number[], reached: Uint8Array, enters: (i: number) => boolean) => {
    const pending = seeds.filter((i) => enters(i));
    let size = 0;
    while (pending.length > 0) {
      const i = pending.pop()!;
      if (reached[i]) continue;
      reached[i] = 1;
      size++;
      for (const n of neighbours(i)) if (!reached[n] && enters(n)) pending.push(n);
    }
    return size;
  };

  const seeds = holes.map(([column, row]) => row * width + column);
  for (let i = 0; i < width * height; i++) {
    const column = i % width;
    if (column === 0 || column === width - 1 || i < width || i >= width * (height - 1)) {
      seeds.push(i);
    }
  }
  const background = new Uint8Array(width * height);
  flood(seeds, background, isBackground);

  // Bits of the neighbouring props may be in the crop: keep only the big pieces.
  const seen = new Uint8Array(background);
  for (let i = 0; i < width * height; i++) {
    if (seen[i]) continue;
    const piece = new Uint8Array(seen);
    const size = flood([i], piece, (n) => !seen[n]);
    if (size < width * height * 0.05) {
      for (let n = i; n < width * height; n++) if (piece[n] && !seen[n]) background[n] = 1;
    }
    seen.set(piece);
  }

  // A soft edge: a pixel is as opaque as the share of its neighbourhood that belongs to the prop.
  for (let i = 0; i < width * height; i++) {
    const near = neighbours(i);
    const kept = near.filter((n) => !background[n]).length;
    pixels[i * 4 + 3] = background[i] ? 0 : Math.round((255 * kept) / near.length);
  }

  execFileSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`].concat([
      '-i',
      '-',
      '-frames:v',
      '1',
      target,
    ]),
    { input: pixels },
  );
}
