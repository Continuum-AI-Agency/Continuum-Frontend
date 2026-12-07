import { describe, expect, it } from 'bun:test';
import { spawn, spawnSync } from 'node:child_process';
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

  it('forwards SIGTERM to the command and exits with its status', async () => {
    const handler =
      "process.on('SIGTERM', () => process.exit(7)); console.log('ready'); setInterval(() => {}, 1000)";
    const child = spawn('node', [script, 'light', 'node', '-e', handler], { cwd: tmpdir(), env });
    await new Promise((resolve) => child.stdout.once('data', resolve));
    child.kill('SIGTERM');
    expect(await new Promise((resolve) => child.on('exit', resolve))).toBe(7);
  });

  it('exits 128+signal when the command is killed by a signal', () => {
    const kill = ['node', '-e', "process.kill(process.pid, 'SIGKILL')"];
    expect(spawnSync('node', [script, 'light', ...kill], { cwd: tmpdir(), env }).status).toBe(137);
  });
});
