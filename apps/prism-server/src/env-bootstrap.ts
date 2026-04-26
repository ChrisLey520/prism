import { config } from 'dotenv';
import { resolve } from 'path';

function loadEnv(): void {
  const root = resolve(process.cwd(), '../..');
  config({ path: resolve(root, '.env') });
  config({ path: resolve(root, '.env.local') });
  config({ path: resolve(process.cwd(), '.env') });
  config();
}

loadEnv();

/** 使用独立库 `observability`（避免 prisma schema 覆盖错误目标库） */
if (!process.env['PRISM_DATABASE_URL']?.trim()) {
  process.env['PRISM_DATABASE_URL'] = 'postgresql://prism:prism_pass@127.0.0.1:5433/observability';
}
