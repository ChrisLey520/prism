import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const prismPort = process.env['PRISM_PORT'] ?? '3031';
const baseURL = `http://127.0.0.1:${prismPort}`;

const prismDatabaseUrl =
  process.env['PRISM_DATABASE_URL'] ?? 'postgresql://prism:prism_pass@127.0.0.1:5433/prism_ci';

export default defineConfig({
  testDir: './tests-prism',
  fullyParallel: false,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    /** 在包目录内执行 prisma/tsx，避免从仓库根 exec prisma 时路径不一致 */
    command: 'pnpm --filter @prism/server run e2e:webserver',
    cwd: repoRoot,
    url: `${baseURL}/health`,
    timeout: 180_000,
    reuseExistingServer: !process.env['CI'],
    env: {
      ...process.env,
      PRISM_PORT: prismPort,
      PRISM_DATABASE_URL: prismDatabaseUrl,
      PRISM_ADMIN_TOKEN: process.env['PRISM_ADMIN_TOKEN'] ?? 'e2e-admin-token',
      PRISM_SEED_PROJECT_KEY:
        process.env['PRISM_SEED_PROJECT_KEY'] ?? 'e2e_project',
      PRISM_SEED_INGEST_TOKEN:
        process.env['PRISM_SEED_INGEST_TOKEN'] ?? 'e2e-ingest-token',
      PRISM_INGEST_PERF_ENABLED: process.env['PRISM_INGEST_PERF_ENABLED'] ?? 'true',
    },
  },
});
