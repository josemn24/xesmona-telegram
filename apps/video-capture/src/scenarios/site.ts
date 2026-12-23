// The tournament site's clips: the league's table, round by round, and the bracket, tie by tie.
import { ROUNDS, TIE_COUNT, type Scene } from '../../site/scenes';
import type { SiteScenario } from '../scenario';
import type { Stage } from '../stage';

const show = (stage: Stage, scene: Scene) =>
  stage.page.evaluate(
    (next) => (window as unknown as { __show(scene: Scene): void }).__show(next),
    scene,
  );

/** Take 4: players move up and down as the six rounds are played. */
export const standingsClip: SiteScenario = {
  id: 'standings',
  start: 'table',
  async play(stage) {
    await stage.wait(500);
    for (let roundsPlayed = 1; roundsPlayed <= ROUNDS; roundsPlayed++) {
      await show(stage, { show: 'table', roundsPlayed });
      await stage.wait(750);
    }
    await stage.wait(1000);
  },
};

/** Take 5: the losers go out one by one, down to the champion. */
export const bracketClip: SiteScenario = {
  id: 'bracket',
  start: 'bracket',
  async play(stage) {
    /** Where the page has to scroll to for a stage to be in the middle of the screen. */
    const middleOf = (index: number) =>
      stage.page
        .locator('section .grid')
        .nth(index)
        .evaluate((grid) => {
          const { top, height } = grid.getBoundingClientRect();
          return window.scrollY + top + height / 2 - window.innerHeight / 2;
        });
    await stage.wait(600);
    for (let tiesPlayed = 1; tiesPlayed <= TIE_COUNT; tiesPlayed++) {
      await show(stage, { show: 'bracket', tiesPlayed });
      await stage.wait(tiesPlayed < 4 ? 350 : 500);
      if (tiesPlayed === 4) await stage.scrollTo(await middleOf(1));
      if (tiesPlayed === 6) await stage.scrollTo(await middleOf(2));
    }
    await stage.wait(1000);
  },
};
