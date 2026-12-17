import { test, expect } from 'bun:test';
import { verifyPromotion } from './verify-promotion.mjs';
const sha = 'a'.repeat(40);
const env = {
  VERCEL_ENV: 'production',
  VERCEL_GIT_COMMIT_REF: 'main',
  VERCEL_GIT_COMMIT_SHA: sha,
  AMON_DIN_PROMOTION_URL: 'https://ci.invalid/promotion',
  AMON_DIN_PROMOTION_TOKEN: 'placeholder',
};
const proof = {
  branch: 'main',
  sha,
  root: 'b'.repeat(40),
  live: 'c'.repeat(40),
  key: 'd'.repeat(64),
};
test('bound evidence only, with no redirects or secret in output', async () => {
  const verified = await verifyPromotion(env, async (_, options) => {
    expect(options.redirect).toBe('error');
    expect(JSON.parse(options.body)).toEqual({ branch: 'main', sha });
    return Response.json(proof);
  });
  expect(verified).toContain(proof.root);
  expect(verified).not.toContain('placeholder');
  for (const bad of [
    { sha: proof.root },
    { branch: 'beta' },
    { root: '' },
    { live: null },
    { key: '' },
  ])
    await expect(
      verifyPromotion(env, async () => Response.json({ ...proof, ...bad })),
    ).rejects.toThrow('Inconsistent');
  await expect(
    verifyPromotion(env, async () => new Response(null, { status: 409 })),
  ).rejects.toThrow('stale');
});
test('absent inputs and wrong environment fail before any request', async () => {
  let count = 0;
  for (const bad of [
    { VERCEL_GIT_COMMIT_REF: 'beta' },
    { VERCEL_GIT_COMMIT_SHA: '' },
    { AMON_DIN_PROMOTION_TOKEN: '' },
    { AMON_DIN_PROMOTION_URL: 'http://ci.invalid/promotion' },
  ])
    await expect(
      verifyPromotion({ ...env, ...bad }, async () => {
        count++;
      }),
    ).rejects.toThrow();
  expect(count).toBe(0);
});
