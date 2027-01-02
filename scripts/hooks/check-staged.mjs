#!/usr/bin/env node
/**
 * The pre-commit checks on what is staged in THIS checkout (the one this file sits in).
 *
 * Every worktree of this repo shares one hooks dir, so the hook cannot know where the monorepo
 * is; it asks this file, in the checkout being committed in.
 *
 * - Inside a monorepo root (this checkout is <root>/Continuum-Frontend, the main checkout or a
 *   sibling worktree): the root's `bun run agent:check -- --staged --scope Continuum-Frontend`,
 *   as before.
 * - Anywhere else (a worktree outside any monorepo root): the same checks, run here, reading and
 *   writing only this checkout.
 *     1. `git diff --cached --check` on this index.
 *     2. Biome on the staged files. This repo has no Biome of its own: the binary and the root
 *        biome.jsonc come, read only, from the monorepo that holds this repo's main checkout (as
 *        scripts/slotted.mjs finds the machine's slots). No monorepo there: skipped, with a line.
 *     3. The bun tests beside each staged file, one process per file (agent:check's focused tests).
 *     4. The auth ratchet is skipped, with a line: it counts root, Backend and Frontend together
 *        against the root's baseline and rewrites that file, so it belongs to a monorepo root.
 *
 *   node scripts/hooks/check-staged.mjs
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const testFilePattern = /\.(test|spec)\.(ts|tsx|js|jsx)$/;
const sourceFilePattern = /\.(ts|tsx|js|jsx)$/;
const biomeFilePattern = /\.(ts|tsx|js|jsx|json|jsonc|css|md|mdx|mjs|cjs)$/;
/** The root biome.jsonc's ignores that reach this repo's files, relative to this repo. */
const biomeIgnored = [
  /(^|\/)(node_modules|\.next|dist|coverage|\.vercel|\.serena|\.playwright-mcp|\.codegraph)\//,
  /^\.next-[^/]*\//,
  /^src\/lib\/supabase\/types\.ts$/,
  /^public\/hyperframes-runtime-[^/]*\.js$/,
];
const testExtensions = ['.test.ts', '.test.tsx', '.spec.ts', '.spec.tsx', '.test.js', '.spec.js'];

/**
 * The monorepo root this checkout is the Continuum-Frontend of, or null. A worktree elsewhere
 * has no root around it, even when the monorepo's main checkout is reachable through git.
 * @param {string} projectRoot
 * @returns {string | null}
 */
export function enclosingMonorepo(projectRoot) {
  const real = realpathSync(projectRoot);
  const parent = path.dirname(real);
  const member = path.join(parent, 'Continuum-Frontend');
  if (!existsSync(path.join(parent, 'scripts', 'agent-validate.mjs'))) return null;
  if (!existsSync(member) || realpathSync(member) !== real) return null;
  return parent;
}

/**
 * The staged files Biome judges, with the root config's ignores applied.
 * @param {string[]} files paths relative to this checkout
 */
export function biomeTargets(files) {
  return files.filter(
    (file) => biomeFilePattern.test(file) && !biomeIgnored.some((pattern) => pattern.test(file)),
  );
}

/**
 * The bun tests a staged change reaches: each staged test, and the tests named after each staged
 * source file, beside it or in a sibling __tests__. e2e/ holds Playwright specs, not bun tests.
 * @param {string} projectRoot
 * @param {string[]} files paths relative to projectRoot
 */
export function relatedTests(projectRoot, files) {
  const tests = new Set();
  for (const file of files) {
    if (/(^|\/)e2e\//.test(file)) continue;
    if (testFilePattern.test(file)) {
      tests.add(file);
      continue;
    }
    if (!sourceFilePattern.test(file)) continue;
    const { dir, name } = path.posix.parse(file);
    for (const extension of testExtensions) {
      for (const candidate of [
        path.posix.join(dir, `${name}${extension}`),
        path.posix.join(dir, '__tests__', `${name}${extension}`),
      ]) {
        if (existsSync(path.join(projectRoot, candidate))) tests.add(candidate);
      }
    }
  }
  return [...tests].filter((file) => existsSync(path.join(projectRoot, file)));
}

/**
 * The monorepo whose Biome this checkout borrows: the one around it, else the one holding this
 * repo's main checkout (found through the shared git dir). Null when neither has Biome.
 * @param {string} projectRoot
 * @returns {string | null}
 */
export function biomeHome(projectRoot) {
  const gitDir = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: projectRoot,
    encoding: 'utf8',
  }).stdout?.trim();
  const homes = [enclosingMonorepo(projectRoot), gitDir ? path.resolve(gitDir, '..', '..') : null];
  return (
    homes.find(
      (home) =>
        home &&
        existsSync(path.join(home, 'biome.jsonc')) &&
        existsSync(path.join(home, 'node_modules', '.bin', 'biome')),
    ) ?? null
  );
}

/** @param {string} command @param {string[]} args @param {string} cwd @param {string} label */
function run(command, args, cwd, label) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) {
    const hint = command === 'bun' ? ' (is bun on PATH?)' : '';
    throw new Error(`could not run ${label}: ${result.error.message}${hint}`);
  }
  if (result.status !== 0) throw new Error(`${label} failed.`);
}

/** @param {string} projectRoot @param {string[]} files */
function runBiome(projectRoot, files) {
  const targets = biomeTargets(files);
  if (targets.length === 0) return console.log('[pre-commit] Biome: no target files staged.');
  const home = biomeHome(projectRoot);
  if (!home) {
    return console.log(
      '[pre-commit] Biome skipped: no monorepo with Biome holds this checkout. Run it from a monorepo root.',
    );
  }
  // The root config ignores **/.worktrees/**, so extend it with every file included; the root's
  // other ignores are applied above, on paths relative to this checkout.
  const configDir = mkdtempSync(path.join(tmpdir(), 'continuum-frontend-biome-'));
  try {
    writeFileSync(
      path.join(configDir, 'biome.json'),
      `${JSON.stringify({ extends: [path.join(home, 'biome.jsonc')], files: { includes: ['**'] } })}\n`,
    );
    console.log(`[pre-commit] Biome on ${targets.length} staged file(s)...`);
    for (let index = 0; index < targets.length; index += 100) {
      run(
        path.join(home, 'node_modules', '.bin', 'biome'),
        [
          'ci',
          `--config-path=${configDir}`,
          '--vcs-enabled=false',
          '--no-errors-on-unmatched',
          '--files-ignore-unknown=true',
          '--diagnostic-level=error',
          '--formatter-enabled=false',
          '--assist-enabled=false',
          ...targets.slice(index, index + 100).map((file) => path.join(projectRoot, file)),
        ],
        projectRoot,
        'Biome',
      );
    }
  } finally {
    rmSync(configDir, { recursive: true, force: true });
  }
}

/** @param {string} projectRoot @param {string[]} files */
function runRelatedTests(projectRoot, files) {
  const tests = relatedTests(projectRoot, files);
  if (tests.length === 0) return console.log('[pre-commit] No related tests found.');
  for (const test of tests) {
    console.log(`[pre-commit] bun test ${test}`);
    // `./` makes bun take it as a path; a bare name is a case-sensitive filter.
    run(
      process.execPath,
      [
        path.join(projectRoot, 'scripts', 'slotted.mjs'),
        'light',
        'bun',
        'test',
        '--timeout=10000',
        '--max-concurrency=4',
        '--bail=1',
        `./${test}`,
      ],
      projectRoot,
      `bun test ./${test}`,
    );
  }
}

function main() {
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const staged = spawnSync(
    'git',
    ['-C', projectRoot, 'diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (staged.status !== 0) throw new Error(`git diff --cached failed: ${staged.stderr}`);
  const files = staged.stdout.split('\0').filter(Boolean);

  const root = enclosingMonorepo(projectRoot);
  if (root) {
    console.log(`[pre-commit] Staged checks through the monorepo root at ${root}...`);
    run(
      'bun',
      [
        'run',
        'agent:check',
        '--',
        '--staged',
        '--scope',
        'Continuum-Frontend',
        ...files.map((file) => path.join(projectRoot, file)),
      ],
      root,
      `bun run agent:check in ${root}`,
    );
    return;
  }

  console.log(`[pre-commit] ${projectRoot} is not inside a monorepo root: checking it on its own.`);
  run(
    'git',
    ['-C', projectRoot, 'diff', '--cached', '--check'],
    projectRoot,
    'git diff --cached --check',
  );
  console.log(
    '[pre-commit] Auth ratchet skipped: it counts the whole monorepo against the root baseline. ' +
      'It runs from a monorepo root (bun run agent:check there).',
  );
  runBiome(projectRoot, files);
  runRelatedTests(projectRoot, files);
}

// realpath: node resolves import.meta.url through symlinks, argv[1] keeps the path it was given.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`[pre-commit] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
