import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { movedSectionRedirects } from './src/components/settings/shell/movedSections';
import { getApiBaseUrl } from './src/lib/api/config';

const distDir = process.env.NEXT_DIST_DIR?.trim();
const tsconfigPath = process.env.NEXT_TSCONFIG_PATH?.trim();

// Monorepo root (one level up from Continuum-Frontend/). Vercel runs the build
// command from Continuum-Frontend, so derive this from cwd rather than
// __dirname, which can be rewritten by Next's config loader.
const currentDirectory = process.cwd();
const monorepoRoot = path.resolve(currentDirectory, '..');
const workspaceRoot = existsSync(path.join(monorepoRoot, 'packages/contracts'))
  ? monorepoRoot
  : currentDirectory;

const nextConfig: NextConfig = {
  // Dev-only routes are named `page.dev.tsx` and are only a page extension in
  // development, so a production build never DISCOVERS them. `src/app/dev-preview/*`
  // holds unauthenticated visual-QA and bench harnesses that render fixture data;
  // gating them at runtime would still ship the route, and `.vercelignore` is an
  // upload filter that a Git deployment does not apply. Vercel runs `bun run build`
  // with NODE_ENV=production, which is exactly the branch below.
  pageExtensions:
    process.env.NODE_ENV === 'development'
      ? ['dev.tsx', 'tsx', 'ts', 'jsx', 'js']
      : ['tsx', 'ts', 'jsx', 'js'],
  // Parallel local benches can opt into an isolated build directory instead
  // of contending with a developer's existing `.next/dev/lock`.
  ...(distDir ? { distDir } : {}),
  // `bun run build` performs the same strict TypeScript gate in a fresh process
  // before the bundler runs. Keeping it separate prevents Next's large type graph
  // from competing with retained compiler memory on Vercel's two-core builder.
  typescript: {
    ignoreBuildErrors: true,
    ...(tsconfigPath ? { tsconfigPath } : {}),
  },
  // The isolated browser benches use 127.0.0.1 rather than localhost so their
  // cookies and local Supabase host match. Keep Turbopack HMR quiet there.
  ...(process.env.NODE_ENV === 'development' ? { allowedDevOrigins: ['127.0.0.1'] } : {}),
  images: {
    // Every remote image here is a Supabase signed URL, and every signing mints a new
    // token, so the optimizer can never cache-hit: each view is billed as a fresh source
    // image. That exhausted the Vercel quota and 402'd every library card. Small
    // previews come from Supabase transforms instead (lib/media/signed-urls.ts).
    unoptimized: true,
    // Next 16 rejects private IPs in the optimizer by default. Local Supabase
    // signed URLs are intentionally private and only available in development.
    ...(process.env.NODE_ENV === 'development' ? { dangerouslyAllowLocalIP: true } : {}),
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/sign/**' },
      // The local Supabase stack signs from http://127.0.0.1:54321; without this
      // every library image throws "Invalid src prop" and takes the page down.
      // Development only — the hosted app never sees this host.
      ...(process.env.NODE_ENV === 'development'
        ? ([
            {
              protocol: 'http',
              hostname: '127.0.0.1',
              port: '54321',
              pathname: '/storage/v1/object/sign/**',
            },
          ] as const)
        : []),
    ],
  },
  // Static shell per route, dynamic content streamed in. Also the prerequisite
  // for partialPrefetching, which throws at config validation without it.
  cacheComponents: true,
  // One reusable App Shell per route instead of one prefetch per visible link.
  partialPrefetching: true,
  // The OpenTelemetry log SDK (instrumentation.ts -> PostHog) must stay out of the Turbopack
  // server bundle; bundling it breaks its global registry, which is how instrumentation and the
  // route handlers share one provider.
  serverExternalPackages: [
    '@opentelemetry/api-logs',
    '@opentelemetry/sdk-logs',
    '@opentelemetry/exporter-logs-otlp-http',
    '@opentelemetry/resources',
  ],
  // Next 16.3 writes its own instructions into AGENTS.md on every `next dev`.
  // Ours is the canonical hand-written guide; keep the generator out of it.
  agentRules: false,
  experimental: {
    // Off: `next dev` otherwise writes its upgrade reminders into AGENTS.md.
    agentUpgrade: false,
    // Off on Vercel. A restored cache that a large change has made stale hung the compile until
    // the 45 minute limit, twice; the same commit compiled cold in 60 s, half of a cached beta build.
    turbopackFileSystemCacheForBuild: !process.env.VERCEL,
    serverActions: {
      bodySizeLimit: '25mb',
    },
    // `experimental.viewTransition` graduated in Next 16.3 — React's
    // <ViewTransition> now works in the App Router with no configuration.
    // lucide-react is already in Next's built-in optimizePackageImports list; it only backs the
    // glyphs Rune does not draw yet (src/components/icons/index.ts).
  },
  turbopack: {
    root: workspaceRoot,
    rules: {
      '*.wgsl': {
        loaders: ['@vgpu/wgsl/loader-webpack'],
        as: '*.js',
      },
    },
  },
  env: {
    NEXT_PUBLIC_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? 'local-dev',
  },
  skipTrailingSlashRedirect: true,
  async redirects() {
    return [
      {
        source: '/',
        destination: '/login',
        permanent: false,
      },
      // Paid media renamed to "Scale". Query strings are preserved by Next.
      {
        source: '/paid-media',
        destination: '/scale',
        permanent: false,
      },
      {
        source: '/paid-media/:path*',
        destination: '/scale/:path*',
        permanent: false,
      },
      // Integrations live in Settings. The OAuth callback at /integrations/callback is
      // intentionally NOT redirected.
      {
        source: '/integrations',
        destination: '/settings/integrations',
        permanent: false,
      },
      // The agent is called Scout; links sent before the rename still open its page.
      {
        source: '/automations/watchman',
        destination: '/automations/scout',
        permanent: false,
      },
      ...movedSectionRedirects(),
    ];
  },
  async rewrites() {
    const api = getApiBaseUrl();
    return [
      // Keep Planner and queue reads available when the browser cannot reach the API host.
      ...[
        '/api/organic/publish-accounts',
        '/api/organic/calendar/drafts/:id/publish-plan',
        '/api/media/client-render-jobs',
      ].map((source) => ({ source, destination: `${api}${source}` })),
      {
        source: '/ingest/static/:path*',
        destination: 'https://us-assets.i.posthog.com/static/:path*',
      },
      {
        source: '/ingest/:path*',
        destination: 'https://us.i.posthog.com/:path*',
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin({
  experimental: {
    messages: {
      path: './messages',
      format: 'json',
      locales: ['en', 'pt-BR', 'es'],
      sourceLocale: 'en',
      precompile: true,
    },
  },
});

const intlConfig = withNextIntl(nextConfig);

// Numbers inside Spanish messages ("12,000 publicaciones") are written the Mexican way. The plugin
// points use-intl's `use-intl/format-message` import at its precompiled formatter; this points it
// at a wrapper of that same formatter that writes numbers in Mexican marks
// (src/i18n/formatMessage.ts). It runs after the plugin because the plugin's alias wins a merge.
export default {
  ...intlConfig,
  turbopack: {
    ...intlConfig.turbopack,
    resolveAlias: {
      ...intlConfig.turbopack?.resolveAlias,
      'use-intl/format-message': './src/i18n/formatMessage.ts',
    },
  },
} satisfies NextConfig;
