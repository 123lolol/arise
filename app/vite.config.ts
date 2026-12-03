import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@scoring': path.resolve(import.meta.dirname, '../supabase/functions/_shared/scoring'),
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    fs: {
      allow: [path.resolve(import.meta.dirname, '..')],
    },
  },
  clearScreen: false,
});
