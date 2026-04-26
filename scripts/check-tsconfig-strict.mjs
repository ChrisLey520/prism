import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const p = resolve(process.cwd(), 'tsconfig.base.json');
const json = JSON.parse(readFileSync(p, 'utf8'));
const v = json?.compilerOptions?.exactOptionalPropertyTypes;
if (v !== true) {
  // eslint-disable-next-line no-console
  console.error(`[strict-check] tsconfig.base.json compilerOptions.exactOptionalPropertyTypes must be true (got ${String(v)})`);
  process.exit(1);
}

// eslint-disable-next-line no-console
console.log('[strict-check] exactOptionalPropertyTypes=true');

