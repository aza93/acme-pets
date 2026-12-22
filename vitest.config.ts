import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Unit tests only: no browser, no database, no network. The journeys that
// need them live in e2e/ (vitest.e2e.config.ts).
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, '.') } },
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts', 'app/**/*.test.ts'],
    globals: false,
    env: { NEXT_PUBLIC_APP_URL: 'http://localhost:4610' },
  },
});
