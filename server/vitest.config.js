import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './tests/global-setup.js',
    // All test files share one database.
    fileParallelism: false,
  },
});
