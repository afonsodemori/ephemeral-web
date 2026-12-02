import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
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
          name: 'integration',
          include: ['test/integration/**/*.test.ts'],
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
          // Each file builds and runs its own server: cap parallel builds so the
          // suite fits in the devcontainer's memory.
          maxWorkers: 4,
          // A project with its own maxWorkers needs its own group: run e2e after the fast projects.
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
