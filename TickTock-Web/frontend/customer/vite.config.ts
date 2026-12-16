import tailwindcss from '@tailwindcss/vite';
import { mobileOffline } from './pwa';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss(), mobileOffline()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    port: 11200,
  },
});
