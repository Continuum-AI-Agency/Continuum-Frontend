import { afterAll, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { biomeTargets, enclosingMonorepo, relatedTests } from './check-staged.mjs';

const scratch = mkdtempSync(path.join(tmpdir(), 'check-staged-test-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function touch(file: string, text = '') {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// Run from a hook, GIT_INDEX_FILE and friends name the repo being committed: these throwaway repos
// must find their own.
for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

const git = (cwd: string, ...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8' });

describe('enclosingMonorepo', () => {
  it('is the parent when this checkout is its Continuum-Frontend', () => {
    const root = path.join(scratch, 'nested');
    touch(path.join(root, 'scripts', 'agent-validate.mjs'));
    mkdirSync(path.join(root, 'Continuum-Frontend'), { recursive: true });
    expect(enclosingMonorepo(path.join(root, 'Continuum-Frontend'))).toBe(realpathSync(root));
  });

  it('is null for a worktree whose parent is no monorepo root', () => {
    const fe = path.join(scratch, 'worktrees', 'fe');
    mkdirSync(fe, { recursive: true });
    expect(enclosingMonorepo(fe)).toBeNull();
  });

  it('is null when the parent is a monorepo root but this checkout is not its Frontend', () => {
    const root = path.join(scratch, 'other');
    touch(path.join(root, 'scripts', 'agent-validate.mjs'));
    mkdirSync(path.join(root, 'Continuum-Frontend'), { recursive: true });
    mkdirSync(path.join(root, 'fe-elsewhere'), { recursive: true });
    expect(enclosingMonorepo(path.join(root, 'fe-elsewhere'))).toBeNull();
  });

  it('is null for a checkout a root only links to: its real parent is no root', () => {
    const root = path.join(scratch, 'linked-root');
    const fe = path.join(scratch, 'linked-fe');
    touch(path.join(root, 'scripts', 'agent-validate.mjs'));
    mkdirSync(fe, { recursive: true });
    symlinkSync(fe, path.join(root, 'Continuum-Frontend'));
    expect(enclosingMonorepo(fe)).toBeNull();
    expect(enclosingMonorepo(path.join(root, 'Continuum-Frontend'))).toBeNull();
  });
});

describe('biomeTargets', () => {
  it('keeps the files Biome reads and drops the root config ignores', () => {
    expect(
      biomeTargets([
        'src/a.tsx',
        'scripts/hooks/check-staged.mjs',
        'messages/es.json',
        'src/app/globals.css',
        'README.md',
        'public/logo.png',
        'bun.lock',
        'scripts/hooks/pre-commit',
        'src/lib/supabase/types.ts',
        'public/hyperframes-runtime-0.4.js',
        'packages/contracts/dist/index.js',
        '.next-gate/server/page.js',
        'node_modules/x/index.js',
      ]),
    ).toEqual([
      'src/a.tsx',
      'scripts/hooks/check-staged.mjs',
      'messages/es.json',
      'src/app/globals.css',
      'README.md',
    ]);
  });
});

describe('relatedTests', () => {
  const repo = path.join(scratch, 'related');
  touch(path.join(repo, 'src/lib/money.ts'));
  touch(path.join(repo, 'src/lib/money.test.ts'));
  touch(path.join(repo, 'src/lib/__tests__/money.spec.tsx'));
  touch(path.join(repo, 'src/lib/lonely.ts'));
  touch(path.join(repo, 'src/ui/Card.test.tsx'));
  touch(path.join(repo, 'e2e/flow.spec.ts'));
  touch(path.join(repo, 'e2e/flow.ts'));

  it('finds the tests beside a source file and in its __tests__', () => {
    expect(relatedTests(repo, ['src/lib/money.ts']).sort()).toEqual([
      'src/lib/__tests__/money.spec.tsx',
      'src/lib/money.test.ts',
    ]);
  });

  it('runs a staged test itself, once', () => {
    expect(relatedTests(repo, ['src/ui/Card.test.tsx', 'src/ui/Card.test.tsx'])).toEqual([
      'src/ui/Card.test.tsx',
    ]);
  });

  it('finds nothing for a file without tests, a non-source file, or a Playwright spec', () => {
    expect(
      relatedTests(repo, ['src/lib/lonely.ts', 'README.md', 'e2e/flow.spec.ts', 'e2e/flow.ts']),
    ).toEqual([]);
  });
});

describe('check-staged in a checkout outside any monorepo root', () => {
  const parent = path.join(scratch, 'standalone');
  const repo = path.join(parent, 'fe');
  mkdirSync(path.join(repo, 'scripts', 'hooks'), { recursive: true });
  copyFileSync(
    path.join(import.meta.dir, 'check-staged.mjs'),
    path.join(repo, 'scripts/hooks/check-staged.mjs'),
  );
  copyFileSync(
    path.join(import.meta.dir, '..', 'slotted.mjs'),
    path.join(repo, 'scripts/slotted.mjs'),
  );
  git(repo, 'init', '-q');
  const check = () =>
    spawnSync('node', [path.join(repo, 'scripts/hooks/check-staged.mjs')], {
      cwd: repo,
      encoding: 'utf8',
    });

  it('checks this checkout alone, says why the ratchet is skipped, and writes nothing beside it', () => {
    touch(path.join(repo, 'notes.txt'), 'clean\n');
    git(repo, 'add', 'notes.txt');
    const result = check();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('is not inside a monorepo root');
    expect(result.stdout).toContain('Auth ratchet skipped');
    expect(readdirSync(parent)).toEqual(['fe']);
  });

  it('refuses whitespace errors in what is staged', () => {
    touch(path.join(repo, 'bad.txt'), 'trailing space \n');
    git(repo, 'add', 'bad.txt');
    const result = check();
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain('trailing whitespace');
  });
});
