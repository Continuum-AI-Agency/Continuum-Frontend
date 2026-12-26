import { expect, test } from 'bun:test';
import path from 'node:path';

// `instant = false` lets a route hold a click until its data arrives. These addresses earn it: each
// checks who is asking and then redirects or refuses, so its status code matters more than its
// first paint. Anything else paints a frame at once: read the session inside <Suspense>, or give
// the segment a loading.tsx.
const REDIRECTING_ROUTES = [
  '[locale]/invite/page.tsx',
  '[locale]/onboarding/page.tsx',
  '[locale]/open/google-drive/page.tsx',
  '[locale]/open/integrations/page.tsx',
  '[locale]/open/live/page.tsx',
  '[locale]/open/planner/page.tsx',
  '[locale]/open/review/[assetId]/page.tsx',
];

test('only redirecting routes opt out of instant navigation', async () => {
  const optedOut: string[] = [];
  for await (const file of new Bun.Glob('**/{page,layout,default}{,.dev}.tsx').scan(import.meta.dir)) {
    const source = await Bun.file(path.join(import.meta.dir, file)).text();
    if (/export const instant\s*=\s*false/.test(source)) optedOut.push(file);
  }
  expect(optedOut.sort()).toEqual(REDIRECTING_ROUTES);
});
