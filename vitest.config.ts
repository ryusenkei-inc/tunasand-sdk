import { configDefaults, defineConfig } from 'vitest/config';

/** 既定（5秒）を超えうる試験の時間切れ（ミリ秒）。タグ slow を付ける（`{ tags: ['slow'] }`） */
const SLOW_TEST_TIMEOUT_MS = 30_000;

export default defineConfig({
  test: {
    tags: [{ name: 'slow', description: 'パッケージ全体の走査（時間切れは SLOW_TEST_TIMEOUT_MS）', timeout: SLOW_TEST_TIMEOUT_MS }],
    exclude: [...configDefaults.exclude, '.app-*/**'],
  },
});
