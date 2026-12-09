// The player's heartbeat while a game is open and visible (ADR 0018): the server sends a turn
// notice in the group only to players it hasn't seen for a while. Presence is a hint: failed
// calls are ignored, and the age of the last beat decides, since a hidden page may be frozen
// before its last call goes out.

/** How often a visible game says the player is watching. The server trusts a beat for 40 s. */
export const HEARTBEAT_MS = 20_000;

export interface PresenceTarget {
  /** Whether the Mini App is on screen now. */
  visible(): boolean;
  /** `POST`: watching; `DELETE`: gone. Never throws. */
  send(method: 'POST' | 'DELETE'): void;
}

export interface Presence {
  /** The Mini App was shown or hidden. */
  visibility(visible: boolean): void;
  /** The game screen closed or the game is over: say so once and stop beating. */
  stop(): void;
}

/** Beats now and every `everyMs` while visible; at once when shown again, and leaves when hidden. */
export function startPresence(target: PresenceTarget, everyMs = HEARTBEAT_MS): Presence {
  let stopped = false;
  const beat = () => {
    if (!stopped && target.visible()) target.send('POST');
  };
  beat();
  const timer = setInterval(beat, everyMs);
  return {
    visibility(visible) {
      if (stopped) return;
      if (visible) beat();
      else target.send('DELETE');
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      target.send('DELETE');
    },
  };
}
