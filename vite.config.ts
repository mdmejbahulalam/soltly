import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // Real accounts live on the Slotly server (see server/). Only used when VITE_REAL_CHANNELS=true.
    proxy: {
      '/api/auth': 'http://127.0.0.1:8790',
      '/api/channels': { target: 'http://127.0.0.1:8790', bypass: (req) => (req.url?.includes('/queue') ? req.url : undefined) },
      '/api/connect': 'http://127.0.0.1:8790',
      // Posts and media live on the server only when VITE_REAL_POSTS=true (the MSW handlers step aside).
      '/api/posts': 'http://127.0.0.1:8790',
      '/api/bulk': 'http://127.0.0.1:8790',
      '/api/comments': 'http://127.0.0.1:8790',
      '/api/media': 'http://127.0.0.1:8790',
      '/api/media-folders': 'http://127.0.0.1:8790',
      '/api/uploads': 'http://127.0.0.1:8790',
      '/api/local': 'http://127.0.0.1:8790',
      // Real numbers from Facebook and YouTube, only when VITE_REAL_ANALYTICS=true.
      '/api/analytics': 'http://127.0.0.1:8790',
      // How to connect Claude (MCP), read from the server.
      '/api/claude': 'http://127.0.0.1:8790',
      // AI image and video generation.
      '/api/ai': 'http://127.0.0.1:8790',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
