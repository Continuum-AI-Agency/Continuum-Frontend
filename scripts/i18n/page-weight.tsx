/**
 * i18n:weight — how many bytes of messages a page's HTML carries.
 *
 *   cd Continuum-Frontend && bun run i18n:weight [layout scope]
 *
 * Renders the real message providers (every FeatureMessages from the root layout down to the
 * page's layout, plus LiveMessages on /dashboard) with React's Flight server, over the real
 * catalogs precompiled as the build does, and weighs the payload the way Next inlines it in the
 * HTML. Only messages are weighed: the page's own components are left out.
 * Default scope: the /dashboard layout, for each language the page, Live and the canvas can be in.
 *
 * Runs under the `react-server` condition, so client components are references, as in a build.
 */
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { plugin } from 'bun';
import compile from 'icu-minify/compile';
import type { ReactNode } from 'react';

type Languages = { page: string; live: 'en' | 'es'; canvas: 'en' | 'es' };

const PROJECT = path.resolve(import.meta.dir, '../..');
const DASHBOARD = 'app/[locale]/(post-auth)/dashboard/layout.tsx';
const PAGES: Languages[] = [
  { page: 'en', live: 'en', canvas: 'en' },
  { page: 'en', live: 'en', canvas: 'es' },
  { page: 'es', live: 'es', canvas: 'es' },
  { page: 'pt-BR', live: 'en', canvas: 'es' },
];

let languages: Languages = PAGES[0] as Languages;

function precompiled(value: unknown): unknown {
  // Through JSON, as the built catalog is: the compiler's own nodes have no prototype.
  if (typeof value === 'string') return JSON.parse(JSON.stringify(compile(value)));
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, child]) => [
      key,
      precompiled(child),
    ]),
  );
}

plugin({
  name: 'page-weight',
  setup(build) {
    build.module('server-only', () => ({ exports: {}, loader: 'object' }));
    build.module('next/navigation', () => ({
      exports: {
        notFound: () => {
          throw new Error('notFound() while weighing messages');
        },
      },
      loader: 'object',
    }));
    build.module('next/root-params', () => ({
      exports: { locale: async () => languages.page },
      loader: 'object',
    }));
    build.module('@/lib/live/readerLocale.server', () => ({
      exports: {
        readLiveReaderLocale: async () => languages.live,
        readLiveCanvasLocale: async () => languages.canvas,
      },
      loader: 'object',
    }));
    build.onResolve({ filter: /^next-intl\/config$/ }, () => ({
      path: path.join(PROJECT, 'src/i18n/request.ts'),
    }));
    build.onLoad({ filter: /\/messages\/[^/]+\/[^/]+\.json$/ }, async ({ path: file }) => ({
      exports: { default: precompiled(await Bun.file(file).json()) },
      loader: 'object',
    }));
    // What the bundler does to a client module the server imports: each export is a reference.
    build.onLoad(
      { filter: /(?:\/src\/.*\.tsx|\/NextIntlClientProvider\.js)$/ },
      async ({ path: file }) => {
        const source = await Bun.file(file).text();
        if (!/^\s*['"]use client['"]/.test(source)) return { contents: source, loader: 'tsx' };
        const { exports } = new Bun.Transpiler({ loader: 'tsx' }).scan(source);
        const references = exports.map((name) => {
          const reference = `registerClientReference(() => {}, ${JSON.stringify(file)}, ${JSON.stringify(name)})`;
          return name === 'default'
            ? `export default ${reference};`
            : `export const ${name} = ${reference};`;
        });
        return {
          contents: `import { registerClientReference } from 'next/dist/compiled/react-server-dom-turbopack/server.node';\n${references.join('\n')}`,
          loader: 'js',
        };
      },
    );
  },
});

const { renderToPipeableStream } = await import(
  'next/dist/compiled/react-server-dom-turbopack/server.node'
);
const { FeatureMessages } = await import('../../src/i18n/FeatureMessages');
const { LiveMessages } = await import('../../src/app/[locale]/(post-auth)/dashboard/LiveMessages');
const { default: manifest } = await import('../../src/i18n/message-scopes.generated.json');
type Scope = keyof typeof manifest.scopes;

/** Any client module resolves to a one-chunk stand-in, so the payload names it and moves on. */
const clientModules = new Proxy(
  {},
  { get: (_, id) => ({ id: String(id).split('/').at(-1), name: '*', chunks: [] }) },
);

function layoutsAround(scope: Scope): Scope[] {
  return (Object.keys(manifest.scopes) as Scope[])
    .filter(
      (other) =>
        path.basename(other) === 'layout.tsx' && scope.startsWith(`${path.dirname(other)}/`),
    )
    .sort((a, b) => b.length - a.length);
}

async function payload(scope: Scope): Promise<string> {
  let tree: ReactNode = scope === DASHBOARD ? <LiveMessages>page</LiveMessages> : 'page';
  for (const layout of layoutsAround(scope))
    tree = <FeatureMessages scope={layout}>{tree}</FeatureMessages>;
  const chunks: Buffer[] = [];
  const failures: unknown[] = [];
  const sink = new PassThrough();
  renderToPipeableStream(tree, clientModules, {
    onError: (error: unknown) => {
      failures.push(error);
    },
  }).pipe(sink);
  for await (const chunk of sink) chunks.push(chunk);
  if (failures.length) throw failures[0];
  return Buffer.concat(chunks).toString('utf8');
}

const kb = (bytes: number) => Math.round(bytes / 100) / 10;
const scope = (process.argv[2] ?? DASHBOARD) as Scope;
if (!(scope in manifest.scopes)) throw new Error(`Unknown layout scope: ${scope}`);
const rows = [];
for (const page of PAGES) {
  languages = page;
  const html = `<script>self.__next_f.push([1,${JSON.stringify(await payload(scope))}])</script>`;
  rows.push({
    page: page.page,
    live: page.live,
    canvas: page.canvas,
    'raw KB': kb(Buffer.byteLength(html)),
    'gzip KB': kb(gzipSync(html).length),
    'brotli KB': kb(brotliCompressSync(html).length),
  });
}
console.log(scope);
console.table(rows);
