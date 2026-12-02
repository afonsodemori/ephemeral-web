import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // No unit tests exist yet; remove once test/unit has files.
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'e2e',
          include: ['test/e2e/**/*.test.ts'],
          environment: 'node',
          // setup() builds the app and starts a server before the tests run.
          hookTimeout: 300_000,
        },
      },
    ],
  },
});
