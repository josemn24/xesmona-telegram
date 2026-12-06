import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { fetchWithTimeout } from './db';

describe('fetchWithTimeout', () => {
  let server: Server | undefined;
  afterEach(() => {
    server?.closeAllConnections();
    server?.close();
    server = undefined;
  });

  /** A server that accepts requests and never answers them. */
  async function silentServer(): Promise<string> {
    server = createServer(() => undefined);
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  it('aborts a request that takes too long', async () => {
    const url = await silentServer();
    const started = Date.now();
    const error: unknown = await fetchWithTimeout(50)(url).catch((e: unknown) => e);
    expect(Date.now() - started).toBeLessThan(2_000);
    expect((error as Error).name).toBe('TimeoutError');
  });

  it("keeps the caller's own signal", async () => {
    const url = await silentServer();
    const controller = new AbortController();
    const request = fetchWithTimeout(10_000)(url, { signal: controller.signal });
    controller.abort();
    const error: unknown = await request.catch((e: unknown) => e);
    expect((error as Error).name).toBe('AbortError');
  });
});
