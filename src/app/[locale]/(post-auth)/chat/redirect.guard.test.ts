// One chat (2026-12-20): the old Jaina tab on Scale and the Agent tab on Organic redirect to
// /jaina, which sends them on to /chat. The tab lives in the query string, so each page redirects
// itself, and it must do so before its own plan gate: an Organic-only brand opening
// /scale?tab=jaina would otherwise land on the Performance Plus gate instead of the chat, which
// opens with either plan. /chat gates on its own rule ('jaina', any of the two plans).
// legacyRedirect.test.ts covers which links redirect where.

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const POST_AUTH = join(import.meta.dir, '..');
const source = (page: string) => readFileSync(join(POST_AUTH, page), 'utf8');

const order = (text: string, first: RegExp, then: RegExp) => {
  const a = text.search(first);
  const b = text.search(then);
  return { a, b };
};

describe('the old Jaina tabs redirect to /jaina before any plan gate', () => {
  for (const [page, from, gate] of [
    ['scale/page.tsx', '/scale', 'scale'],
    ['organic/page.tsx', '/organic', 'organic'],
  ] as const) {
    it(`${from} redirects its old Jaina tab before ProductGate('${gate}')`, () => {
      const text = source(page);
      const { a, b } = order(
        text,
        new RegExp(`legacyJainaHref\\(\\s*'${from}'`),
        new RegExp(`await ProductGate\\(\\s*'${gate}'\\s*\\)`),
      );
      expect(a).toBeGreaterThan(-1);
      expect(b).toBeGreaterThan(-1);
      expect(a).toBeLessThan(b);
      expect(text).toMatch(/if \(jainaHref\) redirect\(jainaHref\);/);
    });
  }

  it('/chat sits behind its own gate, which opens with either plan', () => {
    expect(source('chat/page.tsx')).toMatch(/await ProductGate\(\s*'jaina'\s*\)/);
  });
});
