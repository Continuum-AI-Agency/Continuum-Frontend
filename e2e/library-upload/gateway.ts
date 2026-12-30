// Stands where Supabase's hosted gateway stands: the project's own hostnames over TLS, in front of a
// real storage server. It also serves the page, and answers for the two things that are not storage:
// who is signed in, and the library-upload edge function (a ticket, then a row).

import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerMediaRequestSchema } from '@continuum/contracts';
import { SQL } from 'bun';

const REF = 'abcdefghijklmnopqrst';
const BRAND = '0b9f2c1e-0000-4000-8000-000000000001';
const USERS = {
  member: '0b9f2c1e-0000-4000-8000-000000000003',
  outsider: '0b9f2c1e-0000-4000-8000-000000000004',
};
const secret = readFileSync('jwt-secret', 'utf8').trim();
const db = new SQL('postgres://supabase_admin:test@db:5432/postgres', { max: 1 });

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
function jwt(claims: Record<string, unknown>): string {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const text = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ exp, ...claims })}`;
  return `${text}.${createHmac('sha256', secret).update(text).digest('base64url')}`;
}

const built = await Bun.build({
  entrypoints: ['e2e/library-upload/page.tsx'],
  target: 'browser',
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(`https://${REF}.supabase.co`),
    'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': '"anon"',
    'process.env': '{}',
  },
});
if (!built.success) throw new AggregateError(built.logs, 'the page did not build');
const page = await built.outputs[0].text();

type Seen = { method: string; part: number | null; tus: boolean; status: number; bytes: number };
let seen: Seen[] = [];
let registered: { storagePath: string; sizeBytes: number }[] = [];
let busy = 0;
let busiest = 0;

const cors = (request: Request) => ({
  'access-control-allow-origin': '*',
  'access-control-allow-headers': request.headers.get('access-control-request-headers') ?? '*',
  'access-control-allow-methods': 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS',
  'access-control-expose-headers': '*',
});

async function app(url: URL): Promise<Response> {
  if (url.pathname === '/page.js')
    return new Response(page, { headers: { 'content-type': 'text/javascript' } });
  if (url.pathname === '/session') {
    const sub = USERS[url.searchParams.get('who') as keyof typeof USERS];
    const access_token = jwt({ role: 'authenticated', aud: 'authenticated', sub });
    return Response.json({ brandId: BRAND, session: { access_token, refresh_token: 'none' } });
  }
  // What the storage server was asked since the last time, and what was registered.
  if (url.pathname === '/seen') {
    const answer = { seen, registered, busiest };
    [seen, registered, busiest] = [[], [], 0];
    return Response.json(answer);
  }
  // As when an upload nobody finished is cleared away.
  if (url.pathname === '/expire') {
    await db`delete from storage.s3_multipart_uploads`;
    return new Response('expired');
  }
  if (url.pathname === '/service') return new Response(jwt({ role: 'service_role' }));
  return new Response(
    '<!doctype html><title>uploads</title><div id="root"></div><script type="module" src="/page.js"></script>',
    { headers: { 'content-type': 'text/html' } },
  );
}

async function edgeFunction(request: Request): Promise<Response> {
  const body = await request.json();
  if (body.action === 'sign_upload') {
    const assetId = randomUUID();
    const path = `${body.brandId}/${assetId}/${body.fileName}`;
    return Response.json({ bucket: 'media-source', path, token: 'unused', assetId });
  }
  const { action, ...asset } = body;
  const row = registerMediaRequestSchema.parse(asset);
  registered.push({ storagePath: row.storagePath, sizeBytes: row.sizeBytes });
  return Response.json({
    ok: true,
    status: 'ready',
    assetId: row.assetId,
    versionId: randomUUID(),
    storagePath: row.storagePath,
    signedUrl: 'https://app.test/none',
  });
}

async function storage(request: Request, url: URL): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.set('host', url.host); // signed by the browser, so it must arrive as it was sent
  const part = url.searchParams.get('partNumber');
  if (part) busiest = Math.max(busiest, ++busy);
  let status = 0;
  try {
    const answer = await fetch(
      `http://storage:5000${url.pathname.slice('/storage/v1'.length)}${url.search}`,
      { method: request.method, headers, body: request.body, signal: request.signal },
    );
    status = answer.status;
    if (status >= 400)
      console.log(request.method, status, part ?? '', (await answer.clone().text()).slice(0, 300));
    const out = new Headers(answer.headers);
    const location = out.get('location');
    if (location)
      out.set('location', `${url.origin}/storage/v1/upload/resumable/${location.split('/').pop()}`);
    return new Response(answer.body, { status, headers: out });
  } finally {
    if (part) busy -= 1;
    if (request.method !== 'OPTIONS')
      seen.push({
        method: request.method,
        part: part ? Number(part) : null,
        tus: url.pathname.includes('/upload/resumable'),
        status,
        bytes: Number(request.headers.get('content-length') ?? 0),
      });
  }
}

Bun.serve({
  port: 443,
  tls: { key: Bun.file('tls.key'), cert: Bun.file('tls.crt') },
  maxRequestBodySize: 64 * 1024 * 1024,
  idleTimeout: 255,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.hostname === 'app.test') return app(url);
    // The hosted gateway answers for S3 whether a browser may ask, and lets it read the receipts; the
    // storage server itself does not. live.ts checks that production still does.
    const s3 = url.pathname.startsWith('/storage/v1/s3/');
    if (url.pathname.startsWith('/storage/v1/') && !(s3 && request.method === 'OPTIONS')) {
      const answer = await storage(request, url);
      if (s3)
        for (const [name, value] of Object.entries(cors(request))) answer.headers.set(name, value);
      return answer;
    }
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors(request) });
    let answer = new Response('not part of this test', { status: 404 });
    if (url.pathname === '/functions/v1/library-upload') answer = await edgeFunction(request);
    if (url.pathname === '/auth/v1/user')
      answer = Response.json({ id: USERS.member, aud: 'authenticated', role: 'authenticated' });
    for (const [name, value] of Object.entries(cors(request))) answer.headers.set(name, value);
    return answer;
  },
});
console.log('gateway ready');
