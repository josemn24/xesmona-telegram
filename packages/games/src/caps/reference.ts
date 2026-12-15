// Only imported by tests and the dev build. Compare numbers, not formatted JSON:
// different JS engines need not print the same decimal representation.
import { examples } from './fixtures';
import golden from './golden.json';
import { simulate } from './physics';

// The recorded shots, for tests that compare the Mini App's replay with the server.
export { examples };

export function checkReferences() {
  return examples.map(({ name, before, shot }) => {
    const { end, steps, goal, goalStep } = simulate(before, shot);
    const positions = [...end.caps, end.ball].flatMap((p) => [p.x, p.y]);
    const expected = golden.find((row) => row.name === name);
    const ok =
      !!expected &&
      steps === expected.steps &&
      goal === expected.goal &&
      goalStep === expected.goalStep &&
      positions.length === expected.positions.length &&
      positions.every((v, i) => v === expected.positions[i]);
    return { name, ok, steps, goalStep };
  });
}
