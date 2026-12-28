// Opens a match in the Mini App, against the stand-in backend.
import type { Page } from 'playwright';
import { GAME_ID, type Backend, type Match } from './backend';

/** Loads the Mini App on `match` and waits until it listens for live updates. */
export async function openMatch(page: Page, url: string, backend: Backend, match: Match) {
  await backend.install(page);
  // The Mini App's development mock of Telegram reads who opened which game from here.
  const initData = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: 1, first_name: match.players[match.you], language_code: 'en' }),
    start_param: GAME_ID.replaceAll('-', ''),
    signature: 'video',
    hash: 'video',
  });
  await page.goto(`${url}?${new URLSearchParams({ devInitData: String(initData) })}`);
  await page.locator('main header').waitFor();
  await Promise.race([
    backend.live,
    page.waitForTimeout(15_000).then(() => Promise.reject(new Error('No live updates'))),
  ]);
}
