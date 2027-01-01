import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { addCompileHints, COMPILE_HINT, sharedChunks } from './compile-hints.mjs';

const ROOT_LAYOUT = '[project]/src/app/[locale]/layout';
const SHELL_LAYOUT = '[project]/src/app/[locale]/(post-auth)/layout';
const PAGE = '[project]/src/app/[locale]/(post-auth)/dashboard/page';

// Next 16.3 and earlier: a page's client reference manifest assigns a plain object literal.
function plainManifest(entryJSFiles: Record<string, string[]>) {
  return `globalThis.__RSC_MANIFEST = globalThis.__RSC_MANIFEST || {};\nglobalThis.__RSC_MANIFEST["/[locale]/(post-auth)/dashboard/page"] = ${JSON.stringify({ entryJSFiles })};`;
}

// Next 16.5: a trimmed copy of a real manifest. Chunk paths sit in a shared table `s`, and the
// object refers to them through `s[i]`, the range helper `r(start, count, …)`, the list table `l`
// and the entry helpers `e`/`n`, so it is a script rather than JSON.
const NEXT_16_5_MANIFEST = `(() => {
const p0 = "/_next/static/chunks/", p1 = "server/chunks/ssr/", p2 = "static/chunks/";
const s = [p0+"runtime.js",p1+"[root-of-the-server]__ssr._.js",p2+"root.js",p2+"shell.js",p2+"page.js",p2+"not-found.js"];
const r = (...a) => { const parts = []; for (let i = 0; i < a.length; i += 2) parts.push(s.slice(a[i], a[i] + a[i + 1])); return parts.length === 1 ? parts[0] : [].concat(...parts); };
const l = [[s[0]],[s[1]],r(2,1)];
const e = (id, chunks, async = false) => ({ id, name: "*", chunks, async }), n = (id, chunks, async) => ({ "*": e(id, chunks, async) });
const m = {"moduleLoading":{"prefix":""},"clientModules":{"[project]/node_modules/next/dist/esm/client/components/layout-router.js":e(339756,l[0])},"ssrModuleMapping":{"339756":n(512001,l[1])},"edgeSSRModuleMapping":{},"rscModuleMapping":{},"edgeRscModuleMapping":{},"entryCSSFiles":{},"entryJSFiles":{"${ROOT_LAYOUT}":l[2],"[project]/src/app/[locale]/not-found":r(2,1,5,1),"${SHELL_LAYOUT}":r(2,2),"${PAGE}":r(2,3)}};
(globalThis.__RSC_MANIFEST ??= {})["/[locale]/(post-auth)/dashboard/page"] = m;
})();
`;

// The rest of the real output shape: rootMainFiles in build-manifest.json and the chunk files.
function fixture(manifestSource: string) {
  const distDirectory = mkdtempSync(path.join(tmpdir(), 'compile-hints-'));
  const chunks = path.join(distDirectory, 'static', 'chunks');
  const page = path.join(distDirectory, 'server', 'app', '[locale]', '(post-auth)', 'dashboard');
  mkdirSync(chunks, { recursive: true });
  mkdirSync(page, { recursive: true });
  for (const name of ['runtime', 'root', 'shell', 'page', 'not-found']) {
    writeFileSync(path.join(chunks, `${name}.js`), `(globalThis.TURBOPACK||[]).push(["${name}"]);`);
  }
  writeFileSync(
    path.join(distDirectory, 'build-manifest.json'),
    JSON.stringify({ rootMainFiles: ['static/chunks/runtime.js'] }),
  );
  writeFileSync(path.join(page, 'page_client-reference-manifest.js'), manifestSource);
  directories.push(distDirectory);
  return distDirectory;
}

const directories: string[] = [];
afterAll(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true });
});

function expectSharedChunksHintedOnce(distDirectory: string) {
  const read = (name: string) =>
    readFileSync(path.join(distDirectory, 'static', 'chunks', `${name}.js`), 'utf8');

  expect(addCompileHints(distDirectory)).toBe(3);
  for (const name of ['runtime', 'root', 'shell']) {
    expect(read(name).startsWith(`${COMPILE_HINT}(globalThis.TURBOPACK`)).toBe(true);
  }
  for (const name of ['page', 'not-found']) {
    expect(read(name).startsWith(COMPILE_HINT)).toBe(false);
  }
  expect(addCompileHints(distDirectory)).toBe(0);
}

describe('compile hints', () => {
  it('reads the Next 16.5 manifest script and marks the runtime and shared layout chunks', () => {
    const distDirectory = fixture(NEXT_16_5_MANIFEST);
    expect(sharedChunks(distDirectory).sort()).toEqual([
      'static/chunks/root.js',
      'static/chunks/runtime.js',
      'static/chunks/shell.js',
    ]);
    expectSharedChunksHintedOnce(distDirectory);
  });

  it('still reads the plain-object manifest of earlier Next versions', () => {
    const distDirectory = fixture(
      plainManifest({
        [ROOT_LAYOUT]: ['static/chunks/runtime.js', 'static/chunks/root.js'],
        [SHELL_LAYOUT]: ['static/chunks/shell.js'],
        [PAGE]: ['static/chunks/page.js'],
      }),
    );
    expectSharedChunksHintedOnce(distDirectory);
  });

  it('throws when a shared layout is missing, so the build log says why', () => {
    const distDirectory = fixture(plainManifest({ [ROOT_LAYOUT]: ['static/chunks/root.js'] }));
    expect(() => sharedChunks(distDirectory)).toThrow(SHELL_LAYOUT);
  });
});
