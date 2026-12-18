import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Every test file uses the same test database, so files run one at a time.
    fileParallelism: false,
    env: { NODE_ENV: 'test' },
  },
});
