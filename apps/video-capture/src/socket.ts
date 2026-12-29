// The server's side of a WebSocket, for the Lab only: short text messages, which is all Realtime
// sends here. Node has no WebSocket server of its own.
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

const TEXT = 1;
const CLOSE = 8;
const PING = 9;
const PONG = 10;

function frame(opcode: number, payload: Buffer) {
  const { length } = payload;
  if (length > 0xffff) throw new Error('Too long a message for the Lab');
  const head =
    length < 126
      ? Buffer.from([0x80 | opcode, length])
      : Buffer.from([0x80 | opcode, 126, length >> 8, length & 0xff]);
  return Buffer.concat([head, payload]);
}

/** Accepts an `upgrade` request. Returns how to send to it. */
export function acceptSocket(
  request: IncomingMessage,
  socket: Duplex,
  { onText, onClose }: { onText: (text: string) => void; onClose: () => void },
) {
  const key = `${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`;
  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${createHash('sha1').update(key).digest('base64')}`,
      '\r\n',
    ].join('\r\n'),
  );
  let pending = Buffer.alloc(0);
  socket.on('data', (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    // A chunk can bring part of a message, or several.
    while (pending.length >= 2) {
      const opcode = pending[0]! & 0x0f;
      let length = pending[1]! & 0x7f;
      let at = 2;
      if (length === 127) return void socket.destroy();
      if (length === 126) {
        if (pending.length < 4) return;
        length = pending.readUInt16BE(2);
        at = 4;
      }
      // What a browser sends is always masked.
      if (pending.length < at + 4 + length) return;
      const mask = pending.subarray(at, at + 4);
      const payload = Buffer.from(pending.subarray(at + 4, at + 4 + length));
      for (let i = 0; i < length; i++) payload[i]! ^= mask[i % 4]!;
      pending = pending.subarray(at + 4 + length);
      if (opcode === CLOSE) return void socket.end(frame(CLOSE, payload));
      if (opcode === PING) socket.write(frame(PONG, payload));
      if (opcode === TEXT) onText(payload.toString());
    }
  });
  socket.on('error', () => socket.destroy());
  socket.on('close', onClose);
  return (text: string) => {
    if (socket.writable) socket.write(frame(TEXT, Buffer.from(text)));
  };
}
