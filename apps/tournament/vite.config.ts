/// <reference types="node" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Served by apps/server at /apps/tournament/ (ADR 0021): a plain web page, not a Mini App.
  base: '/apps/tournament/',
  plugins: [react(), tailwindcss()],
  server: { port: Number(process.env.PORT) || 5175 },
});
