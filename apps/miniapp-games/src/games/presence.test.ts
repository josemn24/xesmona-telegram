import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEARTBEAT_MS, startPresence } from './presence';

describe('startPresence', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function target(visible = true) {
    const state = { visible };
    const send = vi.fn<(method: 'POST' | 'DELETE') => void>();
    return { state, send, target: { visible: () => state.visible, send } };
  }

  it('beats at once and then on every interval while visible', () => {
    const { send, target: t } = target();
    startPresence(t);
    expect(send.mock.calls).toEqual([['POST']]);
    vi.advanceTimersByTime(HEARTBEAT_MS * 2);
    expect(send.mock.calls).toEqual([['POST'], ['POST'], ['POST']]);
  });

  it('stays quiet while hidden, leaves when hidden and beats when shown again', () => {
    const { state, send, target: t } = target(false);
    const presence = startPresence(t);
    vi.advanceTimersByTime(HEARTBEAT_MS * 2);
    expect(send).not.toHaveBeenCalled();

    state.visible = true;
    presence.visibility(true);
    expect(send.mock.calls).toEqual([['POST']]);
    state.visible = false;
    presence.visibility(false);
    expect(send.mock.calls).toEqual([['POST'], ['DELETE']]);
  });

  it('leaves once on stop and sends nothing after', () => {
    const { send, target: t } = target();
    const presence = startPresence(t);
    presence.stop();
    presence.stop();
    presence.visibility(true);
    vi.advanceTimersByTime(HEARTBEAT_MS * 3);
    expect(send.mock.calls).toEqual([['POST'], ['DELETE']]);
  });
});
