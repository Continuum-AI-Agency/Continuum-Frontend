import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { handleMock, type MockRequest } from './backend';

// The stand-in for Supabase (Auth + PostgREST) and the Backend that the Next server talks to while
// it renders /dashboard: the Live flows' dev server is started with NEXT_PUBLIC_SUPABASE_URL and
// API_URL pointing here (../playwright.config.ts). The browser's own requests never reach it: each
// test answers them in the page (../fixtures.ts) from the same handler, so a test can hold or
// change an answer. Every answer is invented data (./scenarios.ts).
//
//   bun e2e/live-flows/mock/server.ts            LIVE_FLOWS_MOCK_PORT (default 3494)
//   LIVE_FLOWS_MOCK_LOG=<file>                   one line per request, unmocked ones marked

const PORT = Number(process.env.LIVE_FLOWS_MOCK_PORT ?? 3494);
const LOG = process.env.LIVE_FLOWS_MOCK_LOG ?? '';

const server = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (chunk: Buffer) => chunks.push(chunk));
  req.on('end', () => {
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers[key.toLowerCase()] = value;
      else if (Array.isArray(value)) headers[key.toLowerCase()] = value.join(', ');
    }
    const request: MockRequest = {
      method: req.method ?? 'GET',
      url: new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`),
      headers,
      body: chunks.length ? Buffer.concat(chunks).toString('utf8') : '',
      side: 'server',
    };
    const answer =
      request.url.pathname === '/health'
        ? { status: 200, body: '{"ok":true}', mocked: true }
        : handleMock(request);
    if (LOG)
      appendFileSync(
        LOG,
        `${answer.mocked ? '   ' : '!! '}${request.method} ${request.url.pathname}${request.url.search} ${answer.status}\n`,
      );
    res.writeHead(answer.status, {
      'content-type': answer.contentType ?? 'application/json',
      'access-control-allow-origin': '*',
      ...answer.headers,
    });
    res.end(answer.body);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[live-flows mock] listening on http://127.0.0.1:${PORT}`);
});
