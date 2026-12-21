import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { apiPort, wwwPort } from './read-ports';

export default defineConfig({
  plugins: [react()],
  server: {
    port: wwwPort,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${apiPort}` },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
  },
});
