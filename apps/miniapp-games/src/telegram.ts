import {
  closingBehavior,
  hapticFeedback,
  init,
  initData,
  isTMA,
  miniApp,
  mockTelegramEnv,
  retrieveLaunchParams,
  swipeBehavior,
  themeParams,
  viewport,
} from '@tma.js/sdk-react';
import type { Feedback } from './games/feedback';

/**
 * Outside Telegram (browser in development) we mock the environment so we can
 * iterate on the UI. The mocked initData is NOT signed: the backend will reject it,
 * which is exactly what should happen. For E2E tests use signInitData() from
 * @xesmona/telegram-auth/testing.
 */
function mockEnvForDev() {
  const user = { id: 1, first_name: 'Dev', username: 'dev', language_code: 'en' };
  // `?devInitData=<initData signed with signInitData()>` lets the browser talk to the local
  // server as a real player (signed with the dev bot's token; never in production builds).
  const signed = new URLSearchParams(window.location.search).get('devInitData');
  const tgWebAppData = signed
    ? new URLSearchParams(signed)
    : new URLSearchParams({
        auth_date: String(Math.floor(Date.now() / 1000)),
        user: JSON.stringify(user),
        start_param: 'dev',
        chat_type: 'group',
        chat_instance: '0',
        signature: 'dev',
        hash: 'dev',
      });
  mockTelegramEnv({
    launchParams: {
      tgWebAppData,
      tgWebAppVersion: '9.1',
      tgWebAppPlatform: 'tdesktop',
      tgWebAppThemeParams: {
        bg_color: '#17212b',
        secondary_bg_color: '#232e3c',
        text_color: '#f5f5f5',
        hint_color: '#708499',
        link_color: '#6ab3f3',
        button_color: '#5288c1',
        button_text_color: '#ffffff',
      },
    },
  });
  console.info('[miniapp] Mocked Telegram environment (development only)');
}

export async function initTelegram() {
  // isTMA('complete') checks the real environment (not just the parameters stored in
  // sessionStorage, which survive a reload after mocking the environment).
  if (import.meta.env.DEV && !(await isTMA('complete'))) mockEnvForDev();

  init();
  initData.restore();

  if (miniApp.mount.isAvailable()) {
    miniApp.mount();
    miniApp.bindCssVars();
  }
  if (themeParams.mount.isAvailable()) {
    themeParams.mount();
    themeParams.bindCssVars();
  }
  // Viewport size and expanded state (games will size their boards from it). Not awaited:
  // mounting asks Telegram for the size, which never answers in the mocked dev environment;
  // the viewport signals update when it does.
  // Once mounted, it also exposes the viewport height and the safe areas as CSS variables
  // (`--tg-viewport-*`), which the fullscreen layout pads with.
  if (viewport.mount.isAvailable()) {
    void viewport
      .mount()
      .then(() => {
        if (viewport.bindCssVars.isAvailable() && !viewport.isCssVarsBound()) {
          viewport.bindCssVars();
        }
      })
      .catch((error: unknown) => {
        console.warn('[miniapp] viewport mount failed', error);
      });
  }
  // In games, prevent a vertical swipe from closing the Mini App by accident.
  if (swipeBehavior.mount.isAvailable()) {
    swipeBehavior.mount();
    if (swipeBehavior.disableVertical.isAvailable()) swipeBehavior.disableVertical();
  }

  // Competitive games ask before closing while their clock may run (ADR 0019, useGame).
  if (closingBehavior.mount.isAvailable()) closingBehavior.mount();

  miniApp.ready();
}

// Fullscreen hides Telegram's own header so a game can use the whole screen. Only on phones: on
// desktop it would fill the monitor. Clients without it keep the expanded window.

function onPhone() {
  try {
    const platform = retrieveLaunchParams().tgWebAppPlatform;
    return platform === 'ios' || platform === 'android';
  } catch {
    return false;
  }
}

export function enterFullscreen() {
  if (!onPhone() || !viewport.requestFullscreen.isAvailable() || viewport.isFullscreen()) return;
  void viewport.requestFullscreen().catch((error: unknown) => {
    console.warn('[miniapp] fullscreen refused', error);
  });
}

export function exitFullscreen() {
  if (!viewport.exitFullscreen.isAvailable() || !viewport.isFullscreen()) return;
  void viewport.exitFullscreen().catch((error: unknown) => {
    console.warn('[miniapp] leaving fullscreen failed', error);
  });
}

// Haptics: the events of games/feedback.ts. Each call checks that the client has haptics, so on
// desktop and in the browser it does nothing.

function impact(style: 'light' | 'medium' | 'heavy') {
  if (hapticFeedback.impactOccurred.isAvailable()) hapticFeedback.impactOccurred(style);
}

function notify(type: 'success' | 'warning' | 'error') {
  if (hapticFeedback.notificationOccurred.isAvailable()) hapticFeedback.notificationOccurred(type);
}

/** The light haptic of a tap on a board. */
export const tap = () => impact('light');

/** Each second of the viewer's own clock under 10 s, in a competitive game (ADR 0019). */
export const clockTick = () => impact('light');

/** A move was refused: by the server, or by the engine with a notice. */
export const rejected = () => notify('error');

const GAME_OVER = { won: 'success', lost: 'error', draw: 'warning' } as const;

/** The haptic of a change in the game (games/feedback.ts). */
export function feel(feedback: Feedback) {
  switch (feedback.kind) {
    case 'gameOver':
      return notify(GAME_OVER[feedback.result]);
    case 'moment':
      return impact(feedback.strength);
    case 'yourTurn':
      return impact('medium');
  }
}
