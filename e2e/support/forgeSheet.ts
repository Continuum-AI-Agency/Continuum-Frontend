export const app = 'http://127.0.0.1:3115';
export const api = 'http://127.0.0.1:4498';
export const auth = 'http://127.0.0.1:54321';
export const brandId = '00000000-0000-4000-8000-000000000fb2';
export const scenarios = ['verified', 'failed-read', 'promoting'] as const;
export const widths = [1280, 1920] as const;

export function localOrigins(env: Record<string, string | undefined>) {
  const expected: Record<string, string> = {
    NEXT_PUBLIC_SUPABASE_URL: auth,
    SUPABASE_URL: auth,
    PLAYWRIGHT_BASE_URL: app,
    NEXT_PUBLIC_APP_URL: app,
    NEXT_PUBLIC_SITE_URL: app,
    NEXT_PUBLIC_API_URL: api,
    API_URL: api,
    FORGE_STUDIO_API_URL: api,
  };
  if (env.FORGE_STUDIO_LIVE || env.FORGE_STUDIO_FIRE)
    throw new Error('Hosted Forge options are forbidden');
  for (const [key, origin] of Object.entries(expected)) {
    const value = env[key];
    if (value !== undefined && value !== origin && value !== origin + '/')
      throw new Error('Unexpected ' + key);
  }
  return expected;
}

export function allowedRequest(url: URL) {
  return !url.username && !url.password && [app, api, auth].includes(url.origin);
}

export function assertPublication(
  stage: 'pending' | 'verified' | 'failed-read' | 'promoting',
  text: string,
  running: number,
) {
  const expected = {
    pending: 'Published · checking the layout…',
    verified: 'Published · 0 image spots checked',
    'failed-read': "Published, but we couldn't double-check the layout",
    promoting: 'Publishing',
  };
  if (running !== Number(stage === 'promoting') || !text.includes(expected[stage]))
    throw new Error('Unexpected publication or worker verification state');
}

export function checkDisk(free: number, starting = false) {
  if (free < (starting ? 50 : 20) * 1024 ** 3)
    throw new Error(
      starting ? '50 GiB required before Chrome verification' : 'Disk safety floor reached',
    );
}
