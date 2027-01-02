import { afterAll, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { unstagedManifests, workspaceMembers } from './sync-lockfile.mjs';

const scratch = mkdtempSync(path.join(tmpdir(), 'sync-lockfile-test-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

// Run from a hook, GIT_INDEX_FILE and friends name the repo being committed: these throwaway repos,
// and the git calls of the functions under test, must find their own.
for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];
const env = process.env;
const git = (cwd: string, ...args: string[]) =>
  spawnSync('git', args, { cwd, encoding: 'utf8', env });

function write(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** A git repo with a dependency-free manifest, so bun resolves it without the network. */
function checkout(relative: string) {
  const dir = path.join(scratch, relative);
  const name = path.basename(relative);
  write(
    path.join(dir, 'package.json'),
    `${JSON.stringify({ name, private: true, workspaces: ['packages/*'] })}\n`,
  );
  write(
    path.join(dir, 'packages/lib/package.json'),
    `${JSON.stringify({ name: `${name}-lib` })}\n`,
  );
  git(dir, 'init', '-q');
  git(dir, 'add', 'package.json', 'packages/lib/package.json');
  return dir;
}

describe('workspaceMembers', () => {
  it('expands a trailing * and keeps a literal member that has a manifest', () => {
    const dir = path.join(scratch, 'members');
    write(
      path.join(dir, 'package.json'),
      JSON.stringify({ workspaces: ['packages/*', 'tools/cli', 'missing'] }),
    );
    write(path.join(dir, 'packages/a/package.json'), '{}');
    write(path.join(dir, 'packages/b/package.json'), '{}');
    mkdirSync(path.join(dir, 'packages/no-manifest'), { recursive: true });
    write(path.join(dir, 'tools/cli/package.json'), '{}');
    expect(workspaceMembers(dir).sort()).toEqual(['packages/a', 'packages/b', 'tools/cli']);
  });
});

describe('unstagedManifests', () => {
  it('names the manifests whose working-tree text differs from the index', () => {
    const dir = checkout('unstaged');
    expect(unstagedManifests(dir)).toEqual([]);
    write(path.join(dir, 'packages/lib/package.json'), '{"name":"changed"}\n');
    expect(unstagedManifests(dir)).toEqual(['packages/lib/package.json']);
    git(dir, 'add', 'packages/lib/package.json');
    expect(unstagedManifests(dir)).toEqual([]);
  });

  it('counts a manifest the index has never seen as not staged', () => {
    const dir = checkout('untracked');
    write(path.join(dir, 'bunfig.toml'), '[install]\n');
    expect(unstagedManifests(dir)).toEqual(['bunfig.toml']);
  });
});

describe('sync-lockfile.mjs', () => {
  const parent = path.join(scratch, 'cli');
  const dir = checkout(path.join('cli', 'fe'));
  mkdirSync(path.join(dir, 'scripts/hooks'), { recursive: true });
  copyFileSync(
    path.join(import.meta.dir, 'sync-lockfile.mjs'),
    path.join(dir, 'scripts/hooks/sync-lockfile.mjs'),
  );
  // Run from elsewhere: the checkout is the one the script sits in, not the cwd.
  const sync = (...args: string[]) =>
    spawnSync('node', [path.join(dir, 'scripts/hooks/sync-lockfile.mjs'), ...args], {
      cwd: scratch,
      encoding: 'utf8',
      env,
    });

  it('--check fails on a missing or stale lockfile and writes nothing', () => {
    const result = sync('--check');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('bun.lock is stale');
    expect(existsSync(path.join(dir, 'bun.lock'))).toBe(false);
  });

  it('--stage writes this checkout’s bun.lock, stages it in this checkout’s index, and touches nothing beside it', () => {
    const result = sync('--stage');
    expect(result.status).toBe(0);
    expect(existsSync(path.join(dir, 'bun.lock'))).toBe(true);
    expect(git(dir, 'diff', '--cached', '--name-only').stdout.split('\n')).toContain('bun.lock');
    expect(readdirSync(parent)).toEqual(['fe']);
    expect(sync('--check').status).toBe(0);
  });

  it('--stage refuses while a manifest edit is not staged', () => {
    write(
      path.join(dir, 'package.json'),
      `${JSON.stringify({ name: 'fe', private: true, workspaces: ['packages/*'], version: '2.0.0' })}\n`,
    );
    const result = sync('--stage');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('package.json is not staged');
    expect(result.stderr).toContain('Fix: git add package.json');
  });
});
