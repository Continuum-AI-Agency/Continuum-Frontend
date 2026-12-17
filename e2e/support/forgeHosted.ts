import { loadProdSupabaseEnv } from './prodEnv';

export { PROD_SUPABASE_URL } from './prodEnv';

// The generic Playwright config can discover these specs without loading the Forge config.
export function loadForgeHostedEnv() {
  if (!['1', 'hosted-fixtures'].includes(process.env.FORGE_STUDIO_LIVE ?? '')) {
    throw new Error(
      'Hosted Forge requires FORGE_STUDIO_LIVE=1. Use bun run verify:forge-sheet locally.',
    );
  }
  for (const raw of [process.env.PLAYWRIGHT_BASE_URL, process.env.FORGE_STUDIO_API_URL]) {
    if (!raw) continue;
    const url = new URL(raw);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      throw new Error('Refusing a non-local Forge origin before loading authentication');
  }
  return loadProdSupabaseEnv();
}
