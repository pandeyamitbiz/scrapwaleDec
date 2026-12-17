import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    fileParallelism: false, testTimeout: 20000, hookTimeout: 30000,
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5433/scrapwale_test', DEV_FIXED_TOTP: '123456', ADMIN_REQUIRE_TOTP: 'true', NODE_ENV: 'test', ADMIN_ORIGINS: 'http://localhost:5174' },
  },
});
