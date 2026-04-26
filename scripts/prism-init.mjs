import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const adminToken = process.env.PRISM_ADMIN_TOKEN || randomBytes(24).toString('hex');
if (!process.env.PRISM_ADMIN_TOKEN) {
  // eslint-disable-next-line no-console
  console.log(`\n[prism-init] Generated PRISM_ADMIN_TOKEN:\n${adminToken}\n`);
}

// 1) prisma generate + db push + seed
run('pnpm', ['-C', 'apps/prism-server', 'exec', 'prisma', 'generate']);
run('pnpm', ['-C', 'apps/prism-server', 'exec', 'prisma', 'db', 'push']);
run('pnpm', ['-C', 'apps/prism-server', 'exec', 'prisma', 'db', 'seed']);

// 2) Print env hints
// eslint-disable-next-line no-console
console.log('[prism-init] Done. Env hints:');
// eslint-disable-next-line no-console
console.log(`- PRISM_ADMIN_TOKEN=${adminToken}`);
// eslint-disable-next-line no-console
console.log('- PRISM_DATABASE_URL=<your db url>');

