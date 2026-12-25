// What a scenario does on screen: wait, tap, drag, and let the opponent move. Time only moves here,
// one video frame at a time.
import type { Locator, Page } from 'playwright';
import type { Backend } from './backend';

export const FPS = 60;
const FRAME_MS = 1000 / FPS;

export interface Point {
  x: number;
  y: number;
}

const ease = (t: number) => t * t * (3 - 2 * t);

export class Stage {
  private finger = { x: 180, y: 700, down: 0, opacity: 0 };

  constructor(
    readonly page: Page,
    private readonly onFrame: () => Promise<void>,
  ) {}

  private async frame() {
    await this.page.evaluate(
      ([ms, finger]) =>
        (
          window as unknown as { __video: { step(ms: number, f: unknown): Promise<void> } }
        ).__video.step(ms, finger),
      [FRAME_MS, this.finger] as const,
    );
    await this.onFrame();
  }

  /** Runs `each` with the progress, from just over 0 to 1, over `ms` of video. */
  private async during(ms: number, each: (t: number) => void | Promise<void>) {
    const frames = Math.max(1, Math.round(ms / FRAME_MS));
    for (let i = 1; i <= frames; i++) {
      await each(i / frames);
      await this.frame();
    }
  }

  wait(ms: number) {
    return this.during(ms, () => {});
  }

  /** The finger glides to a point; it fades in the first time. */
  async moveTo(to: Point, ms = 350) {
    const { x, y, opacity } = this.finger;
    await this.during(ms, (t) => {
      const e = ease(t);
      this.finger.x = x + (to.x - x) * e;
      this.finger.y = y + (to.y - y) * e;
      this.finger.opacity = opacity + (1 - opacity) * e;
    });
  }

  async hideFinger(ms = 200) {
    await this.during(ms, (t) => void (this.finger.opacity = 1 - t));
  }

  async tap(at: Point) {
    await this.moveTo(at);
    await this.during(70, (t) => void (this.finger.down = t));
    await this.page.mouse.click(at.x, at.y);
    await this.during(110, (t) => void (this.finger.down = 1 - t));
  }

  async centreOf(target: Locator): Promise<Point> {
    const box = await target.boundingBox();
    if (!box) throw new Error(`${String(target)} is not on screen`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  async tapOn(target: Locator) {
    await this.tap(await this.centreOf(target));
  }

  /**
   * Presses at `from`, follows `path` and lets go at its end. `path` is asked again on every frame,
   * because the page may move under the finger.
   */
  async drag(from: Point, path: (t: number) => Promise<Point>, { ms = 700, hold = 250 } = {}) {
    await this.moveTo(from);
    await this.page.mouse.move(from.x, from.y);
    await this.page.mouse.down();
    this.finger.down = 1;
    const follow = async (t: number) => {
      const at = await path(t);
      Object.assign(this.finger, at);
      await this.page.mouse.move(at.x, at.y);
    };
    await this.during(ms, (t) => follow(ease(t)));
    await this.during(hold, () => follow(1));
    await this.page.mouse.up();
    this.finger.down = 0;
  }

  /** Scrolls the page smoothly to `top`, in CSS pixels. */
  async scrollTo(top: number, ms = 600) {
    const from = await this.page.evaluate(() => window.scrollY);
    await this.during(ms, (t) =>
      this.page.evaluate((y) => window.scrollTo(0, y), from + (top - from) * ease(t)),
    );
  }
}

/** A stage with a game on it, and an opponent. */
export class GameStage extends Stage {
  constructor(
    page: Page,
    readonly backend: Backend,
    onFrame: () => Promise<void>,
  ) {
    super(page, onFrame);
  }

  async opponentMoves(move: unknown) {
    await this.backend.opponentMoves(move);
    await this.delivered();
  }

  /** The opponent taps "Ready", in a match that starts in its `lobby`. */
  async opponentReady() {
    await this.backend.opponentReady();
    await this.delivered();
  }

  /** Starts the clock of the player to move, in a match with `clocks`. */
  async startClock() {
    await this.backend.startClock();
    await this.delivered();
  }

  /** Real time, for a message to cross to the page; the video's clock is stopped. */
  private delivered() {
    return this.page.waitForTimeout(60);
  }
}
