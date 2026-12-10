import {
  init,
  initData,
  isTMA,
  miniApp,
  mockTelegramEnv,
  themeParams,
  viewport,
} from '@tma.js/sdk-react';

const DARK = {
  bg_color: '#17212b',
  secondary_bg_color: '#232e3c',
  text_color: '#f5f5f5',
  hint_color: '#708499',
  link_color: '#6ab3f3',
  button_color: '#5288c1',
  button_text_color: '#ffffff',
} as const;
const LIGHT = {
  bg_color: '#ffffff',
  secondary_bg_color: '#f4f4f5',
  text_color: '#000000',
  hint_color: '#707579',
  link_color: '#3390ec',
  button_color: '#3390ec',
  button_text_color: '#ffffff',
} as const;

/**
 * Outside Telegram (browser in development) we mock the environment so we can iterate on the
 * UI. The mocked initData is NOT signed: the server answers 401, as it should. In development:
 * - `?devInitData=<initData signed with signInitData()>` calls the local server as that user;
 * - `?sample` shows sample metrics with no server (App.tsx);
 * - `?theme=light` uses a light theme instead of the dark one.
 */
function mockEnvForDev() {
  const params = new URLSearchParams(window.location.search);
  const signed = params.get('devInitData');
  const user = { id: 1, first_name: 'Dev', username: 'dev', language_code: 'en' };
  const tgWebAppData = signed
    ? new URLSearchParams(signed)
    : new URLSearchParams({
        auth_date: String(Math.floor(Date.now() / 1000)),
        user: JSON.stringify(user),
        chat_type: 'sender',
        signature: 'dev',
        hash: 'dev',
      });
  mockTelegramEnv({
    launchParams: {
      tgWebAppData,
      tgWebAppVersion: '9.1',
      tgWebAppPlatform: 'tdesktop',
      tgWebAppThemeParams: params.get('theme') === 'light' ? LIGHT : DARK,
    },
  });
  console.info('[miniapp-admin] Mocked Telegram environment (development only)');
}

export async function initTelegram() {
  // isTMA('complete') checks the real environment, not parameters left in sessionStorage.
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
  // Not awaited: the mocked dev environment never answers the size request.
  if (viewport.mount.isAvailable()) {
    void viewport
      .mount()
      .then(() => {
        if (viewport.expand.isAvailable()) viewport.expand();
      })
      .catch((error: unknown) => console.warn('[miniapp-admin] viewport mount failed', error));
  }

  miniApp.ready();
}
