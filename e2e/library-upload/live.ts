// After a release: is the parallel upload in what browsers download, and will storage take it from there?
// Reads only: it signs in as nobody and starts no upload. So it cannot see whether storage still lets a
// browser read a piece's receipt (ETag), which it says only on a piece it accepted.
//   bun e2e/library-upload/live.ts [https://app.trycontinuum.ai]

const site = (process.argv[2] ?? 'https://app.trycontinuum.ai').replace(/\/$/, '');
const text = async (path: string) => {
  const answer = await fetch(site + path);
  if (!answer.ok) throw new Error(`${path} answered ${answer.status}`);
  return answer.text();
};
const problems: string[] = [];

const html = await text('/library');
const files = new Set<string>();
let waiting = [html];
let found = false;
while (waiting.length > 0) {
  const next = new Set<string>();
  for (const body of waiting) {
    found ||= body.includes('/storage/v1/s3/') && body.includes('AWS4-HMAC-SHA256');
    for (const [file] of body.matchAll(/static\/[\w.~/%-]+?\.js/g))
      if (!files.has(file)) next.add(file);
  }
  for (const file of next) files.add(file);
  // A chunk can name one that no page asks for, so a missing one is not a finding.
  waiting = await Promise.all([...next].map((file) => text(`/_next/${file}`).catch(() => '')));
}
console.log(`${files.size} script files; parallel upload ${found ? 'is' : 'is NOT'} in them`);
if (!found) problems.push('the live site does not carry the parallel upload');

const ref = /https:\/\/([a-z0-9]{20})\.supabase\.co/.exec(html)?.[1];
if (!ref) problems.push('the page names no hosted Supabase project, so the parallel way is off');
else {
  const url = `https://${ref}.storage.supabase.co/storage/v1/s3/media-source/none`;
  const signed = ['authorization', 'x-amz-content-sha256', 'x-amz-date', 'x-amz-security-token'];
  const list = (answer: Response, name: string) =>
    (answer.headers.get(`access-control-allow-${name}`) ?? '').toLowerCase().split(/\s*,\s*/);
  // What a browser asks before it opens an upload, and before it sends a piece.
  for (const [method, headers] of [
    ['POST', [...signed, 'cache-control', 'content-type']],
    ['PUT', signed],
  ] as const) {
    const answer = await fetch(url, {
      method: 'OPTIONS',
      headers: {
        origin: site,
        'access-control-request-method': method,
        'access-control-request-headers': headers.join(','),
      },
    });
    const names = list(answer, 'headers');
    const open =
      answer.ok &&
      ['*', site].includes(answer.headers.get('access-control-allow-origin') ?? '') &&
      ['*', method.toLowerCase()].some((name) => list(answer, 'methods').includes(name)) &&
      // To a browser, * covers every header but authorization.
      headers.every(
        (name) => names.includes(name) || (name !== 'authorization' && names.includes('*')),
      );
    console.log(`storage ${open ? 'lets' : 'does NOT let'} a browser on ${site} ${method}`);
    if (!open) problems.push(`storage does not allow ${method} from this site`);
  }
  // Nobody signed this, so a working endpoint refuses it; anything else means it moved.
  const answer = await fetch(url, { method: 'HEAD', headers: { origin: site } });
  const refused = answer.status;
  console.log(`storage refuses an unsigned request (${refused})`);
  if (refused < 400 || refused >= 500 || refused === 404)
    problems.push(`the parallel endpoint answered ${refused} to an unsigned request`);
  if (!['*', site].includes(answer.headers.get('access-control-allow-origin') ?? ''))
    problems.push('a browser may not read what the parallel endpoint answers');
}
for (const problem of problems) console.error(`FAIL ${problem}`);
process.exit(problems.length > 0 ? 1 : 0);
