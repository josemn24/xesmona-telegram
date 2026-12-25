// The takes of the competitive mode video.
import { AbsoluteFill, interpolate, Sequence, spring, useCurrentFrame } from 'remotion';
import { Caption } from '../components/caption';
import { Finger } from '../components/finger';
import { Framed, Recording } from '../components/recording';
import { RIBBON } from '../components/ribbon';
import { Sound } from '../components/sound';
import { Still } from '../components/still';
import { COLORS, DISPLAY } from '../theme';
import { FPS, type Crop } from '../timeline';
import type { TakeProps } from '../video';
import { Hand, Message } from './clock';

/** The second at which this part of the take's voice is said, from 0 to 1. */
const saidAt = ({ plan }: TakeProps, part: number) => {
  const line = plan.lines[0]!;
  return line.start + line.seconds * part;
};

export function Question() {
  return (
    <>
      <Still image="07-xes-commitment" zoom={[1, 1.08]} origin="50% 40%" />
      <Caption ribbon size={104} from={0.6}>
        Modo competitivo
      </Caption>
    </>
  );
}

/** The hours go by, and nobody is in a hurry. */
export function Casual({ plan }: TakeProps) {
  const seconds = useCurrentFrame() / FPS;
  const minutes = interpolate(seconds, [0, plan.seconds], [9 * 60, 21 * 60]);
  return (
    <>
      <Still image="09-clock" origin="50% 32%" zoom={[1, 1.05]}>
        <Hand angle={minutes / 2} length={150} width={20} />
        <Hand angle={minutes * 6} length={215} width={12} />
      </Still>
      <Caption size={150} sub="Sin prisa">
        Casual
      </Caption>
    </>
  );
}

/** How long the clocks wait, so that the time runs out on "lo pagas". */
const WAIT = 2.2;
/** When it runs out in the recording. */
const ZERO = 3.6;

export function Live({ media }: TakeProps) {
  const zero = WAIT + ZERO;
  return (
    <>
      <Sound name="ticking" media={media} at={WAIT} until={zero} volume={0.35} />
      <Sound name="ticking" media={media} at={WAIT + 0.5} until={zero} volume={0.35} />
      <Recording
        clip="clocks"
        crop={{ x: 30, y: 30, width: 1020, height: 1090 }}
        media={media}
        hold={WAIT}
        caption="Competitivo"
        captionSize={120}
        sub="En directo y con reloj"
      />
    </>
  );
}

export function Why(props: TakeProps) {
  const second = saidAt(props, 0.52);
  return (
    <>
      <Still image="11-empty-chair" origin="50% 35%" />
      <Caption size={104} until={second}>
        Sin partidas muertas
      </Caption>
      <Caption size={104} from={second}>
        Más juego limpio
      </Caption>
    </>
  );
}

// The phone's recording shows other people's messages: these crops, at these seconds, leave them
// out. Check every frame again if any of them changes.

/** The list of commands, without the chat's pictures on its left. */
const COMMANDS: Crop = { x: 148, y: 300, width: 910, height: 1140 };
/** The command sent and its invitation, over the keyboard. */
const SENT: Crop = { x: 110, y: 625, width: 960, height: 665 };
/** The invitation at the bottom of the chat, with no keyboard. */
const INVITATION: Crop = { x: 110, y: 1265, width: 960, height: 875 };

/** When /caps is chosen in the list. */
const CHOSEN = 2.6;

export function Command() {
  const cut = Math.round((CHOSEN + 0.3) * FPS);
  return (
    <>
      <Still image="02-room" dim={0.65} />
      <Caption at="top" size={100} from={0.1}>
        1. Envía el comando
      </Caption>
      <Sequence durationInFrames={cut}>
        <Framed clip="activate-mode" crop={COMMANDS} from={5.1} until={6.2}>
          <Finger x={21} y={73.4} at={CHOSEN} />
        </Framed>
      </Sequence>
      <Sequence from={cut}>
        <Framed clip="activate-mode" crop={SENT} from={9.1} until={10.9} />
      </Sequence>
    </>
  );
}

/** The second of the recording that take 6 starts at, and when its button is tapped in it. */
const BEFORE = 11.9;
const TAPPED = 14.3;

export function Activate({ media }: TakeProps) {
  const tap = TAPPED - BEFORE;
  return (
    <Recording
      clip="activate-mode"
      crop={INVITATION}
      media={media}
      from={BEFORE}
      until={BEFORE + 6}
      caption="2. Pulsa Competitive"
      captionSize={96}
      camera={[
        { at: 0.5, zoom: 1, x: 0.4, y: 1 },
        { at: 1.5, zoom: 1.4, x: 0.4, y: 1 },
        { at: tap + 0.3, zoom: 1.4, x: 0.4, y: 1 },
        { at: tap + 1, zoom: 1, x: 0.4, y: 1 },
      ]}
    >
      <Finger x={44} y={92.2} at={tap} />
    </Recording>
  );
}

export function Join(props: TakeProps) {
  const now = saidAt(props, 0.45);
  const join = saidAt(props, 0.88);
  const frame = useCurrentFrame();
  const mark = interpolate(frame / FPS, [0.7, 1, now, now + 0.3], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <Recording
      clip="activate-mode"
      crop={INVITATION}
      media={props.media}
      from={16.5}
      caption="3. Tu rival pulsa Join"
      captionSize={96}
      camera={[
        { at: 0.2, zoom: 1, x: 0.25, y: 0.38 },
        { at: 1, zoom: 1.7, x: 0.25, y: 0.38 },
        { at: now, zoom: 1.7, x: 0.25, y: 0.38 },
        { at: now + 0.7, zoom: 1.5, x: 0.2, y: 0.85 },
      ]}
    >
      <div
        style={{
          position: 'absolute',
          left: '3.5%',
          top: '34%',
          width: '49%',
          height: '8.4%',
          border: `7px solid ${COLORS.gold}`,
          borderRadius: 18,
          opacity: mark,
        }}
      />
      <Finger x={22.7} y={78.3} at={join} />
    </Recording>
  );
}

export function GetReady({ media }: TakeProps) {
  return (
    <Recording
      clip="ready-lobby"
      crop={{ x: 20, y: 20, width: 1040, height: 1270 }}
      media={media}
      hold={0.8}
      caption="4. Preparaos"
      captionSize={110}
      sub="Tenéis 2 minutos"
    />
  );
}

/** The two players agree on it in the chat. */
export function Agreed(props: TakeProps) {
  return (
    <>
      <Still image="02-room" dim={0.35} />
      <div
        style={{
          position: 'absolute',
          inset: '620px 80px auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 50,
        }}
      >
        <Message text="¿Jugamos sin reloj?" size={88} from={saidAt(props, 0.05)} />
        <Message text="¡Vale, en casual!" size={88} mine from={saidAt(props, 0.42)} />
      </div>
      <Caption size={104} from={saidAt(props, 0.6)}>
        Solo si lo acordáis los dos
      </Caption>
    </>
  );
}

interface StepProps {
  order: string;
  button: string;
  /** When it lands, in seconds. */
  at: number;
}

function Step({ order, button, at }: StepProps) {
  const frame = useCurrentFrame() - Math.round(at * FPS);
  const landed = spring({ frame, fps: FPS, config: { damping: 15, stiffness: 220 } });
  return (
    <div
      style={{
        ...DISPLAY,
        ...RIBBON,
        width: 940,
        display: 'flex',
        alignItems: 'center',
        gap: 40,
        fontSize: 112,
        color: COLORS.cream,
        opacity: frame < 0 ? 0 : Math.min(1, frame / 3),
        transform: `scale(${interpolate(landed, [0, 1], [1.8, 1])})`,
      }}
    >
      <span style={{ color: COLORS.gold }}>{order}</span>
      {button}
    </div>
  );
}

export function Order(props: TakeProps) {
  const first = saidAt(props, 0.46);
  const then = saidAt(props, 0.88);
  return (
    <>
      <Still image="02-room" dim={0.6} />
      {[first, then].map((at) => (
        <Sound key={at} name="stamp" media={props.media} at={at + 0.1} volume={0.5} />
      ))}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', gap: 70 }}>
        <Step order="1.º" button="Competitive" at={first} />
        <Step order="2.º" button="Join" at={then} />
      </AbsoluteFill>
    </>
  );
}
