import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// The standalone mirror has no SQL or render fixtures. An integrated checkout has both.
const checkout = resolve(import.meta.dir, '../../..');
export const fixtureRoot = [checkout, resolve(checkout, '..')].find((dir) =>
  existsSync(resolve(dir, 'scripts/contracts-vendor-check.mjs')),
);
