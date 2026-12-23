// The equaliser: a full-power shot sends the ball off an opposing cap and into the net. Not the
// winning goal, because the end of a match shrinks the pitch to make room for a button.
import { caps, type Point, type State } from '@xesmona/games/caps';
import type { Scenario } from '../scenario';

/** Seat 0 to shoot at 0–1, from a position reached by two bots. */
export const position: State = {
  caps: [
    { x: 306, y: 952 },
    { x: 200, y: 887 },
    { x: 449, y: 790 },
    { x: 244, y: 478 },
    { x: 459, y: 674 },
    { x: 300, y: 72 },
    { x: 461, y: 366 },
    { x: 384, y: 473 },
    { x: 326, y: 505 },
    { x: 180, y: 352 },
  ],
  ball: { x: 188, y: 575 },
  formations: ['balanced', 'balanced'],
  formationSeed: 1277199998,
  isKickoff: false,
  score: [0, 1],
  timeouts: [0, 0],
  shots: 18,
  starting: 0,
  turn: 0,
  last: null,
};

export const SHOOTER = 1;
/** How far the finger pulls the cap back, in CSS pixels: past the length of a full-power shot. */
export const PULL: Point = { x: -5, y: 66 };

export const capFootballClip: Scenario = {
  id: 'cap-football',
  match: { engine: caps, state: position, players: ['Alex', 'Sam'], you: 0 },
  async play(stage) {
    // Where the cap is on screen now: near an edge, the pitch shrinks while the finger pulls.
    const cap = async () => {
      const box = await stage.page.locator('.caps-field').boundingBox();
      if (!box) throw new Error('The pitch is not on screen');
      const scale = box.width / 632;
      const { x, y } = position.caps[SHOOTER]!;
      return { x: box.x + (x + 16) * scale, y: box.y + (y + 50) * scale };
    };
    await stage.wait(300);
    await stage.drag(await cap(), async (t) => {
      const { x, y } = await cap();
      return { x: x + PULL.x * t, y: y + PULL.y * t };
    });
    await stage.hideFinger();
    // The shot lasts about 1 s and the celebration 1.5 s: end before the caps walk back.
    await stage.wait(2100);
  },
  reached: (state) => (state as State).score[0] === 1,
};
