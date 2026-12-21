// Browser evidence for organic:v2:workspace:e2e:bench: a loopback-only network fence, every console
// error and warning, page errors, failed requests and responses >= 400, and focused screenshots.
// URLs are reduced to origin + path before they are kept (signed URLs carry tokens in the query),
// and console text is truncated and stripped of anything that looks like a bearer or a JWT.

import fs from 'node:fs';
import path from 'node:path';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { FE_ORIGIN, isLoopbackUrl } from './plan';

export type Issue = { kind: string; where: string; detail: string; at: string };

const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const BEARER = /Bearer\s+\S+/gi;

export function safeUrl(raw: string): string {
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`;
  } catch {
    return 'unparseable-url';
  }
}

export function safeText(raw: string, max = 300): string {
  return raw
    .replace(JWT, '<jwt>')
    .replace(BEARER, 'Bearer <redacted>')
    .replace(/https?:\/\/[^\s)'"]+/g, (url) => safeUrl(url))
    .slice(0, max);
}

// A cold webpack compile outlives Chrome's preload timer. Keep these exact dev notices
// in the report separately from application warnings. Never suppress errors or off-site traffic.
export function devNotice(type: string, message: string): boolean {
  if (type !== 'warning') return false;
  // React Flow issues its plan reminder only in development.
  if (message.startsWith('React Flow: It seems like you are hiding the attribution. Please only do this when you are subscribed to React Flow Pro')) return true;
  if (/^(?:%c%s%c )?Route \/\[locale\]\/(?:login|organic(?:\/canvas)?) is rendering with server caches disabled\. For this navigation, Component Metadata in React DevTools /.test(message)) return true;
  const url = /^The resource (\S+) was preloaded using link preload but not used within a few seconds/.exec(message)?.[1];
  return Boolean(url?.startsWith(`${FE_ORIGIN}/_next/static/`) && /\.(?:woff2|css)(?:\?|$)/.test(url));
}

type Expected = { pattern: RegExp; status: number; remaining: number; label: string };

export class Diagnostics {
  readonly issues: Issue[] = [];
  readonly blockedHosts: string[] = [];
  private readonly expected: Expected[] = [];
  private shot = 0;

  constructor(
    private readonly runDir: string,
    private readonly bePath = /\/api\//,
  ) {
    fs.mkdirSync(path.join(runDir, 'shots'), { recursive: true });
  }

  /** Fence and listeners for every page this context opens, popups included. */
  async attach(context: BrowserContext): Promise<void> {
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.startsWith('data:') || url.startsWith('blob:') || isLoopbackUrl(url)) {
        await route.continue();
        return;
      }
      let host = 'unparseable';
      try {
        host = new URL(url).host;
      } catch {
        // kept as unparseable
      }
      this.blockedHosts.push(host);
      this.record('egress-blocked', host, route.request().resourceType());
      await route.abort('blockedbyclient');
    });
    context.on('page', (page) => this.watch(page));
    for (const page of context.pages()) this.watch(page);
  }

  private watch(page: Page): void {
    page.on('console', (message) => {
      const type = message.type();
      if (type !== 'error' && type !== 'warning') return;
      const kind = devNotice(type, message.text()) ? 'dev-notice' : `console-${type}`;
      this.record(kind, safeUrl(page.url()), safeText(message.text()));
    });
    page.on('pageerror', (error) => {
      this.record('page-error', safeUrl(page.url()), safeText(error.message));
    });
    page.on('requestfailed', (request) => {
      const failure = request.failure()?.errorText ?? 'failed';
      // The fence's own aborts are already recorded as egress-blocked.
      if (failure.includes('BLOCKED_BY_CLIENT')) return;
      // A navigation away cancels in-flight fetches; that is not an app failure.
      if (failure.includes('ERR_ABORTED') && request.resourceType() !== 'fetch') return;
      // Status 0 marks a failure the step provokes on purpose (a dropped acknowledgement).
      const match = this.expected.find(
        (e) => e.remaining > 0 && e.status === 0 && e.pattern.test(request.url()),
      );
      if (match) {
        match.remaining -= 1;
        this.record('expected-status', safeUrl(request.url()), `dropped (${match.label})`);
        return;
      }
      this.record('request-failed', safeUrl(request.url()), failure);
    });
    page.on('response', (response) => {
      const status = response.status();
      if (status < 400) return;
      const url = response.url();
      const match = this.expected.find(
        (e) => e.remaining > 0 && e.status === status && e.pattern.test(url),
      );
      if (match) {
        match.remaining -= 1;
        this.record('expected-status', safeUrl(url), `${status} (${match.label})`);
        return;
      }
      this.record(
        this.bePath.test(url) ? 'backend-status' : 'response-status',
        safeUrl(url),
        String(status),
      );
    });
  }

  /** A response the next step provokes on purpose (a stale decision answers 409). */
  expect(pattern: RegExp, status: number, label: string, count = 1): void {
    this.expected.push({ pattern, status, remaining: count, label });
  }

  record(kind: string, where: string, detail: string): void {
    this.issues.push({ kind, where, detail, at: new Date().toISOString() });
  }

  /** Every recorded issue that fails the run: all of them except identified dev notices and provoked statuses. */
  failures(): Issue[] {
    return this.issues.filter((issue) => issue.kind !== 'expected-status' && issue.kind !== 'dev-notice');
  }

  /** Issues since a mark, so each step can be graded on what it alone caused. */
  mark(): number {
    return this.issues.length;
  }

  /**
   * Reclassify, by name, the issues a provoked fault is expected to raise since `mark` (the
   * console line a dropped fetch logs). Each one stays in the report, labelled as provoked.
   */
  waiveSince(mark: number, test: (issue: Issue) => boolean, label: string): number {
    let waived = 0;
    for (const issue of this.issues.slice(mark)) {
      if (issue.kind === 'expected-status' || !test(issue)) continue;
      issue.detail = `${issue.kind}: ${issue.detail} (provoked: ${label})`;
      issue.kind = 'expected-status';
      waived += 1;
    }
    return waived;
  }

  failuresSince(mark: number): Issue[] {
    return this.issues.slice(mark).filter((issue) => issue.kind !== 'expected-status' && issue.kind !== 'dev-notice');
  }

  /** A focused element screenshot, numbered, never full-page. Returns the file name. */
  async capture(target: Locator, name: string): Promise<string> {
    this.shot += 1;
    const file = `${String(this.shot).padStart(2, '0')}-${name.replace(/[^a-z0-9-]/gi, '-')}.png`;
    await target.screenshot({
      path: path.join(this.runDir, 'shots', file),
      animations: 'disabled',
    });
    return file;
  }

  writeReport(extra: Record<string, unknown>): void {
    fs.writeFileSync(
      path.join(this.runDir, 'report.json'),
      `${JSON.stringify(
        {
          ...extra,
          issues: this.issues,
          blockedHosts: [...new Set(this.blockedHosts)],
          screenshots: this.shot,
        },
        null,
        2,
      )}\n`,
    );
  }
}
