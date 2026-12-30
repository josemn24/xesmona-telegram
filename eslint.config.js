import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/.turbo/**',
      '**/database.types.ts',
      // Generated, and not in git.
      'apps/tournament-video/out/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Runs in the recorded page, not in Node.
    files: ['apps/video-capture/src/virtual-time.js'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: [
      'apps/miniapp-*/**/*.{ts,tsx}',
      'apps/tournament/src/**/*.{ts,tsx}',
      'apps/tournament-video/src/**/*.{ts,tsx}',
    ],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
);
