/// <reference types="node" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const serverUrl = process.env.SERVER_URL ?? 'http://localhost:3000';

export default defineConfig({
  // Served by apps/server at /apps/admin/, next to the games Mini App (ADR 0020).
  base: '/apps/admin/',
  plugins: [react(), tailwindcss()],
  server: {
    port: Number(process.env.PORT) || 5174,
    // Allows opening the panel through an HTTPS tunnel (cloudflared, ngrok…).
    allowedHosts: true,
    proxy: {
      '/health': serverUrl,
      '/api': serverUrl,
    },
  },
});
