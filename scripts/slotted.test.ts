import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const script = path.join(import.meta.dir, 'slotted.mjs');
const env = { ...process.env };
delete env.CONTINUUM_SLOTS_HELD;
// Exits 0 only when slots.mjs ran it (slots.mjs hands the child CONTINUUM_SLOTS_HELD).
const probe = ['node', '-e', 'process.exit(process.env.CONTINUUM_SLOTS_HELD ? 0 : 3)'];
const run = (cwd: string) => spawnSync('node', [script, 'light', ...probe], { cwd, env }).status;
const gitDir = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
  cwd: import.meta.dir,
  encoding: 'utf8',
}).stdout.trim();
const inMonorepo = existsSync(path.resolve(gitDir, '../../scripts/factory/slots.mjs'));

describe('slotted', () => {
  it.skipIf(!inMonorepo)('runs the command inside a monorepo slot', () => {
    expect(run(import.meta.dir)).toBe(0);
  });

  it('runs the command directly outside the monorepo', () => {
    expect(run(tmpdir())).toBe(3);
  });
});
