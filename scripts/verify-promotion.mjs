import { fileURLToPath } from 'node:url';

const revision = (value) =>
  typeof value === 'string' && /^[0-9a-f]{40}$/.test(value) && !/^0+$/.test(value);
export async function verifyPromotion(env, request = fetch) {
  const {
    VERCEL_GIT_COMMIT_REF: branch,
    VERCEL_GIT_COMMIT_SHA: sha,
    AMON_DIN_PROMOTION_URL: url,
    AMON_DIN_PROMOTION_TOKEN: token,
  } = env;
  if (env.VERCEL_ENV === 'preview' && branch && !['main', 'beta'].includes(branch))
    return 'Preview only';
  if (
    !revision(sha) ||
    !['main', 'beta'].includes(branch) ||
    !token ||
    !url ||
    (env.VERCEL_ENV === 'production' && branch !== 'main')
  )
    throw new Error('Missing protected branch or promotion inputs');
  const endpoint = new URL(url);
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.pathname !== '/promotion' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    throw new Error('Expected HTTPS promotion endpoint');
  const response = await request(endpoint, {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-promotion-token': token },
    body: JSON.stringify({ branch, sha }),
    signal: AbortSignal.timeout(15000),
  });
  if (response.status !== 200)
    throw new Error(
      'Missing or stale amon-din evidence (' + response.status + '). Retry after CI.',
    );
  const proof = await response.json();
  if (
    proof.branch !== branch ||
    proof.sha !== sha ||
    !revision(proof.root) ||
    !revision(proof.live) ||
    !/^[a-f0-9]{64}$/.test(proof.key)
  )
    throw new Error('Inconsistent promotion evidence');
  return (
    'Verified ' + sha + ' root ' + proof.root + ' serving ' + proof.live + ' evidence ' + proof.key
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(await verifyPromotion(process.env));
