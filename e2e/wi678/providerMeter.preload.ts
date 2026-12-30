/**
 * WI-678: writes down every request the bench Backend makes to another machine, with the usage the
 * provider reports, so a run can say what it cost. Loaded into a bench-owned Backend only:
 *
 *   WI678_PROVIDER_LEDGER=<file> bun run dev:be --preload=<this file>
 *
 * It covers `fetch` (Gemini, Apify) and node:https (the Firecrawl SDK uses axios). It changes no
 * request or answer, and records hosts and model names only: some providers take their key in the
 * URL, so a URL is never written.
 */
import fs from 'node:fs';
import type { ClientRequest, IncomingMessage } from 'node:http';
import https from 'node:https';

const target = process.env.WI678_PROVIDER_LEDGER;
if (!target) throw new Error('WI678_PROVIDER_LEDGER must name the ledger file');
const ledger = target;
const LOCAL = /^(localhost|127\.0\.0\.1|\[?::1\]?)$/;
if (!LOCAL.test(new URL(process.env.SUPABASE_URL ?? 'http://unset').hostname))
  throw new Error('the bench Backend must use the local database: SUPABASE_URL is not local');
const write = (entry: Record<string, unknown>) =>
  fs.appendFileSync(ledger, `${JSON.stringify(entry)}\n`);
write({ type: 'meter', atMs: Date.now(), pid: process.pid });

const GOOGLE_MODELS =
  /(?:^|[.-])aiplatform\.googleapis\.com$|^generativelanguage\.googleapis\.com$/;

interface Usage {
  inputTokens: number;
  outputTokens: number;
  images: number;
  usageRead: boolean;
}
const NO_USAGE: Usage = { inputTokens: 0, outputTokens: 0, images: 0, usageRead: true };

function begin(host: string) {
  const id = crypto.randomUUID();
  const startedAtMs = Date.now();
  write({ type: 'start', atMs: startedAtMs, id, host });
  return (
    status: number | null,
    usage: Usage = NO_USAGE,
    model: string | null = null,
    imageSize: string | null = null,
  ) =>
    write({
      type: 'call',
      atMs: Date.now(),
      id,
      host,
      startedAtMs,
      status,
      model,
      imageSize,
      ...usage,
    });
}

/** The last count of a streamed answer is the total, so the last match wins. */
function lastCount(text: string, key: string): number | null {
  const found = [...text.matchAll(new RegExp(`"${key}"\\s*:\\s*(\\d+)`, 'g'))].at(-1);
  return found ? Number(found[1]) : null;
}

export function readGoogleUsage(text: string): Usage {
  const inputTokens = lastCount(text, 'promptTokenCount');
  return {
    inputTokens: inputTokens ?? 0,
    // Thinking is billed as output.
    outputTokens:
      (lastCount(text, 'candidatesTokenCount') ?? 0) + (lastCount(text, 'thoughtsTokenCount') ?? 0),
    images: [...text.matchAll(/"mime_?[tT]ype"\s*:\s*"image\//g)].length,
    usageRead: inputTokens !== null,
  };
}

const requestedImageSize = (body: unknown): string | null =>
  typeof body === 'string' ? (/"imageSize"\s*:\s*"([^"]+)"/.exec(body)?.[1] ?? null) : null;

const realFetch = globalThis.fetch;
const metered = async (
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): Promise<Response> => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (LOCAL.test(url.hostname) || !url.protocol.startsWith('http')) return realFetch(input, init);
  const finish = begin(url.hostname);
  const google = GOOGLE_MODELS.test(url.hostname);
  const model = google ? (/\/models\/([^/:]+)/.exec(url.pathname)?.[1] ?? null) : null;
  const size = google ? requestedImageSize(init?.body) : null;
  let response: Response;
  try {
    response = await realFetch(input, init);
  } catch (error) {
    finish(null, NO_USAGE, model, size);
    throw error;
  }
  if (!google || !response.ok) finish(response.status, NO_USAGE, model, size);
  else
    void response
      .clone()
      .text()
      .then(readGoogleUsage, (): Usage => ({ ...NO_USAGE, usageRead: false }))
      .then((usage) => finish(response.status, usage, model, size));
  return response;
};
globalThis.fetch = Object.assign(metered, realFetch);

const realRequest = https.request;
https.request = ((...args: Parameters<typeof https.request>) => {
  const request = Reflect.apply(realRequest, https, args) as ClientRequest;
  const host = String(request.getHeader('host') ?? request.host ?? 'unknown').replace(/:\d+$/, '');
  if (LOCAL.test(host)) return request;
  const finish = begin(host);
  let open = true;
  const once = (status: number | null) => {
    if (!open) return;
    open = false;
    finish(status);
  };
  request.once('response', (response: IncomingMessage) => {
    response.once('close', () => once(response.statusCode ?? null));
  });
  request.once('error', () => once(null));
  request.once('close', () => once(null));
  return request;
}) as typeof https.request;
