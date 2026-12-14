import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// This package lives at packages/db-types in the monorepo and, mirrored, inside the Frontend repo,
// so the Frontend's src is either beside the monorepo's packages/ or beside the mirror's.
const frontendSrc = [
  join(import.meta.dir, '../../../Continuum-Frontend/src'),
  join(import.meta.dir, '../../../src'),
].find(existsSync);

const SERVER_ONLY_IMPORT =
  /from\s+['"](@continuum\/db-types\/server|[^'"]*db-types\/src\/(server|billing-private\.database\.types))(\.ts)?['"]/;

function serverOnlyImporters(src: string): string[] {
  return readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|tsx|mts|js|jsx)$/.test(file))
    .filter((file) => SERVER_ONLY_IMPORT.test(readFileSync(join(src, file), 'utf8')));
}

test.skipIf(!frontendSrc)('the Frontend never imports the server-only billing types', () => {
  expect(serverOnlyImporters(frontendSrc ?? '')).toEqual([]);
});
