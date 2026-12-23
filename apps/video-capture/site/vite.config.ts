import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The page the site clips are recorded from; started by src/record.ts.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), tailwindcss()],
  // The site's components come from another workspace: one React for both.
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { port: Number(process.env.PORT) || 5191 },
});
