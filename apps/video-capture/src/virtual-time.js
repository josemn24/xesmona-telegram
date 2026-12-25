// Runs in the page before the Mini App. It replaces every source of time (Date, performance.now,
// timers, animation frames and CSS animations), so the recorder can move the page one video frame
// at a time and take as long as it needs on each. Plain JS: it is injected as it is.
(() => {
  const real = {
    now: performance.now.bind(performance),
    raf: window.requestAnimationFrame.bind(window),
    fetch: window.fetch.bind(window),
    Date,
  };
  const epoch = Date.now() - real.now();
  let now = real.now();
  let frozen = false;
  let nextId = 1;
  let inFlight = 0;
  const timers = new Map();
  let frames = new Map();
  /** When each CSS animation or transition was first seen, in virtual time. */
  const started = new WeakMap();

  performance.now = () => now;
  window.Date = class extends real.Date {
    constructor(...args) {
      if (args.length === 0) super(epoch + now);
      else super(...args);
    }
    static now() {
      return Math.floor(epoch + now);
    }
  };

  const addTimer =
    (every) =>
    (callback, delay, ...args) => {
      const id = nextId++;
      const ms = Math.max(every ? 1 : 0, Number(delay) || 0);
      timers.set(id, { at: now + ms, run: () => callback(...args), every: every ? ms : null });
      return id;
    };
  window.setTimeout = addTimer(false);
  window.setInterval = addTimer(true);
  window.clearTimeout = window.clearInterval = (id) => void timers.delete(id);
  window.requestAnimationFrame = (callback) => {
    const id = nextId++;
    frames.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (id) => void frames.delete(id);
  window.fetch = async (...args) => {
    inFlight++;
    try {
      return await real.fetch(...args);
    } finally {
      inFlight--;
    }
  };

  function advance(ms) {
    const target = now + ms;
    for (;;) {
      let next;
      for (const [id, timer] of timers) {
        if (timer.at <= target && (!next || timer.at < next.timer.at)) next = { id, timer };
      }
      if (!next) break;
      now = Math.max(now, next.timer.at);
      if (next.timer.every === null) timers.delete(next.id);
      else next.timer.at = now + next.timer.every;
      next.timer.run();
    }
    now = target;
    const due = frames;
    frames = new Map();
    for (const callback of due.values()) callback(now);
  }

  /** Lets React's scheduler and pending promises run: they don't depend on timers. */
  const settle = () =>
    new Promise((resolve) => {
      let turns = 4;
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => (--turns ? port2.postMessage(null) : (port1.close(), resolve()));
      port2.postMessage(null);
    });

  function syncAnimations() {
    for (const animation of document.getAnimations()) {
      if (!started.has(animation)) {
        started.set(animation, now);
        animation.pause();
      }
      const elapsed = now - started.get(animation);
      const end = animation.effect.getComputedTiming().endTime;
      if (elapsed >= end) animation.finish();
      else animation.currentTime = elapsed;
    }
  }

  // Until the recorder freezes it, the page runs in real time to load.
  const live = () => {
    if (frozen) return;
    advance(Math.max(0, real.now() - now));
    real.raf(live);
  };
  real.raf(live);

  let finger;
  function drawFinger({ x, y, down, opacity }) {
    if (!finger) {
      finger = document.createElement('div');
      finger.style.cssText =
        'position:fixed;left:-22px;top:-22px;width:44px;height:44px;border-radius:50%;' +
        'background:rgb(255 255 255/.42);border:2px solid rgb(255 255 255/.9);' +
        'box-shadow:0 2px 10px rgb(0 0 0/.45);pointer-events:none;z-index:2147483647;' +
        'box-sizing:border-box';
      document.body.append(finger);
    }
    finger.style.opacity = String(opacity);
    finger.style.transform = `translate(${x}px,${y}px) scale(${1 - 0.25 * down})`;
  }

  window.__video = {
    freeze() {
      frozen = true;
      syncAnimations();
    },
    async step(ms, pointer) {
      drawFinger(pointer);
      advance(ms);
      await settle();
      while (inFlight > 0) await settle();
      await settle();
      syncAnimations();
    },
  };
})();
