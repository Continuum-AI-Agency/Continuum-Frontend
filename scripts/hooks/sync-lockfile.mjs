#!/usr/bin/env node
/**
 * Keep THIS checkout's `bun.lock` in sync with its manifests.
 *
 * Vercel clones this repo standalone and installs with `--frozen-lockfile`, so a `package.json`
 * edit that lands without a regenerated lockfile is a red deploy:
 *
 *   error: lockfile had changes, but lockfile is frozen
 *
 * The checkout is the one this file sits in, whichever worktree that is. Nothing outside it is
 * read or written: git runs against this checkout (and the index the hook was given), and the
 * only file written is its `bun.lock`.
 *
 * Why the temp mirror: `bun install` walks UP the tree looking for a workspace root, so run in
 * place it can resolve against a monorepo around this checkout. The manifests are copied into a
 * temp dir with no parent `package.json` and resolved there, which is exactly what Vercel sees.
 *
 * Usage (`bun run lockfile:sync` / `bun run lockfile:check`):
 *   node scripts/hooks/sync-lockfile.mjs [--check] [--stage]
 *
 *   --check  report drift and exit 1; never writes
 *   --stage  refuse when a manifest differs from the index; after writing, `git add` the
 *            lockfile so it joins the pending commit (the pre-commit hook)
 */

import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Copied into the mirror when present: everything bun reads to resolve a graph. */
const RESOLUTION_INPUTS = ['package.json', 'bunfig.toml', 'bun.lock', '.npmrc'];

/**
 * Expand the `workspaces` globs of a manifest into member directories. Bun supports a trailing
 * `*` on the final segment (`packages/*`); anything else is a literal path.
 * @param {string} dir
 * @returns {string[]}
 */
export function workspaceMembers(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const patterns = Array.isArray(manifest.workspaces)
    ? manifest.workspaces
    : (manifest.workspaces?.packages ?? []);

  const members = [];
  for (const pattern of patterns) {
    if (!pattern.endsWith('/*')) {
      if (existsSync(join(dir, pattern, 'package.json'))) members.push(pattern);
      continue;
    }
    const parent = pattern.slice(0, -2);
    if (!existsSync(join(dir, parent))) continue;
    for (const entry of readdirSync(join(dir, parent), { withFileTypes: true })) {
      const member = `${parent}/${entry.name}`;
      if (entry.isDirectory() && existsSync(join(dir, member, 'package.json'))) {
        members.push(member);
      }
    }
  }
  return members;
}

/**
 * The manifests of `dir` whose working-tree text differs from the index. The lockfile resolves
 * from the working tree, so committing it beside an unstaged manifest edit ships a lockfile the
 * committed manifest cannot produce.
 * @param {string} dir
 * @returns {string[]}
 */
export function unstagedManifests(dir) {
  return ['package.json', 'bunfig.toml', '.npmrc']
    .concat(workspaceMembers(dir).map((member) => `${member}/package.json`))
    .filter((file) => existsSync(join(dir, file)))
    .filter((file) => {
      let indexed;
      try {
        indexed = execFileSync('git', ['-C', dir, 'show', `:${file}`], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
          maxBuffer: 64 * 1024 * 1024,
        });
      } catch {
        return true; // on disk but not in the index: untracked, so not staged either
      }
      return indexed !== readFileSync(join(dir, file), 'utf8');
    });
}

/**
 * Resolve `dir`'s lockfile in an isolated mirror of its manifests.
 * @param {string} dir
 * @returns {string} the lockfile bun writes for those manifests
 */
export function resolveLockfile(dir) {
  const mirror = mkdtempSync(join(tmpdir(), 'continuum-frontend-lockfile-'));
  try {
    for (const file of RESOLUTION_INPUTS) {
      if (existsSync(join(dir, file))) copyFileSync(join(dir, file), join(mirror, file));
    }
    for (const member of workspaceMembers(dir)) {
      mkdirSync(join(mirror, member), { recursive: true });
      copyFileSync(join(dir, member, 'package.json'), join(mirror, member, 'package.json'));
    }
    try {
      execFileSync('bun', ['install', '--lockfile-only', '--ignore-scripts'], {
        cwd: mirror,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      const detail = [error.stdout, error.stderr]
        .map((chunk) => chunk?.toString().trim())
        .filter(Boolean)
        .join('\n');
      throw new Error(`bun could not resolve the dependency graph:\n${detail || error.message}`);
    }
    if (!existsSync(join(mirror, 'bun.lock'))) throw new Error('bun produced no lockfile');
    return readFileSync(join(mirror, 'bun.lock'), 'utf8');
  } finally {
    rmSync(mirror, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const stage = args.includes('--stage');
  const dir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const lockfilePath = join(dir, 'bun.lock');
  const log = (line) => console.log(`[lockfile] ${line}`);
  const fail = (line) => {
    console.error(`[lockfile] ${line}`);
    process.exit(1);
  };

  if (stage) {
    const unstaged = unstagedManifests(dir);
    if (unstaged.length > 0) {
      const them = unstaged.length > 1 ? 'them' : 'it';
      fail(
        `bun.lock resolves from the working tree, but ${unstaged.join(', ')} ` +
          `${unstaged.length > 1 ? 'are' : 'is'} not staged in ${dir}.\n` +
          `[lockfile] Committing the lockfile without ${them} gives Vercel a manifest that cannot produce it.\n` +
          `[lockfile] Fix: git add ${unstaged.join(' ')}`,
      );
    }
  }

  let resolved;
  try {
    resolved = resolveLockfile(dir);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }

  const current = existsSync(lockfilePath) ? readFileSync(lockfilePath, 'utf8') : '';
  if (current === resolved) {
    log(`bun.lock matches its manifests (${dir}).`);
    return;
  }

  if (checkOnly) {
    console.error(`[lockfile] bun.lock is stale in ${dir}: its manifests have moved on.`);
    console.error('[lockfile] Vercel installs with --frozen-lockfile and will fail on this.');
    fail('Fix: bun run lockfile:sync, then commit bun.lock.');
  }

  writeFileSync(lockfilePath, resolved);
  log(`regenerated ${lockfilePath} from its manifests.`);
  if (stage) {
    execFileSync('git', ['-C', dir, 'add', '--', 'bun.lock'], { stdio: 'inherit' });
    log('staged bun.lock into this commit.');
  } else {
    log('commit the updated bun.lock.');
  }
}

// realpath: node resolves import.meta.url through symlinks, argv[1] keeps the path it was given.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
