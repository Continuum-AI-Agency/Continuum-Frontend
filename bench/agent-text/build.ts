// Bundles page.tsx with this checkout's own components into <out>, a folder strobe can serve as one
// side of the comparison. From each checkout (copy this folder into one that lacks it):
//   bun bench/agent-text/build.ts <out>
import path from 'node:path';

const out = path.resolve(process.argv[2] ?? '.strobe/agent-text');
const here = import.meta.dir;

const result = await Bun.build({
  entrypoints: [path.join(here, 'page.tsx')],
  outdir: out,
  target: 'browser',
  minify: true,
  splitting: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'eager-prose',
      setup(build) {
        // `next/dynamic` renders nothing outside Next; the bench wants the component it wraps.
        build.onLoad({ filter: /SafeMarkdownLazy\.tsx$/ }, () => ({
          contents: "export { SafeMarkdown } from './SafeMarkdown';",
          loader: 'tsx',
        }));
        build.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' }));
      },
    },
  ],
});
if (!result.success) throw new AggregateError(result.logs, 'agent-text bench build failed');
await Bun.write(
  path.join(out, 'index.html'),
  '<!doctype html><meta charset="utf-8"><title>agent-text</title><body><script>globalThis.process = { env: {} };</script><script type="module" src="./page.js"></script></body>',
);
await Bun.write(
  path.join(out, 'serve.ts'),
  `Bun.serve({ hostname: '127.0.0.1', port: Number(process.argv[2]), fetch: (request) => {
  const { pathname } = new URL(request.url);
  return new Response(Bun.file(import.meta.dir + (pathname === '/' ? '/index.html' : pathname)));
} });
`,
);
