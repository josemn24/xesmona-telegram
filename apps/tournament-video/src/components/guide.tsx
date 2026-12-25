import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { FPS, type PlannedTake } from '../timeline';

/** For the draft only: the take, and what the voice will say while its audio doesn't exist. */
export function Guide({ plan }: { plan: PlannedTake }) {
  const seconds = useCurrentFrame() / FPS;
  const line = plan.lines.find(
    ({ file, start, seconds: length }) => !file && seconds >= start && seconds < start + length,
  );
  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        padding: 24,
        font: '600 32px ui-monospace, monospace',
        color: 'white',
      }}
    >
      <div style={{ alignSelf: 'flex-start', padding: '8px 16px', background: '#000b' }}>
        {plan.take.id} · {seconds.toFixed(1)} s{line && ` · 🎙 ${line.text}`}
      </div>
    </AbsoluteFill>
  );
}
