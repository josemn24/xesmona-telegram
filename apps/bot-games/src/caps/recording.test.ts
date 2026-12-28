// Cap Football must keep doing exactly what `recordings/` says. If one of these fails in a
// refactor, the refactor is wrong. A deliberate change to the physics, the formations or the bot
// records them again in the same commit, with the reason:
//   CAPS_RECORD=1 pnpm --filter @xesmona/bot-games exec vitest run src/caps/recording.test.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { botGames, crowded, openPlay, shotLine } from './recording';

const FOLDER = new URL('./recordings/', import.meta.url);

function check(file: string, lines: string[], describe: (line: number) => unknown) {
  const url = new URL(file, FOLDER);
  if (process.env.CAPS_RECORD === '1') {
    mkdirSync(FOLDER, { recursive: true });
    writeFileSync(url, lines.join('\n') + '\n');
    return;
  }
  const recorded = readFileSync(url, 'utf8').trimEnd().split('\n');
  const different = lines.flatMap((line, i) => (line === recorded[i] ? [] : [i]));
  const first = different[0];
  if (first !== undefined) {
    expect.fail(
      `${different.length} of ${lines.length} lines differ from ${file}, the first at line ${first + 1}\n` +
        `recorded: ${recorded[first]}\n` +
        `now:      ${lines[first]}\n` +
        `${JSON.stringify(describe(first))}`,
    );
  }
  expect(lines).toHaveLength(recorded.length);
}

it('plays every recorded shot exactly as before', () => {
  const shots = [...openPlay(), ...crowded()];
  expect(shots).toHaveLength(5000);
  check('shots.txt', shots.map(shotLine), (i) => shots[i]);
}, 60_000);

it('chooses the same shots in the recorded bot games', () => {
  const lines = [...botGames()];
  check('bot.txt', lines, (i) => ({ previous: lines[i - 1] }));
}, 60_000);
