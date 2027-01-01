// The background agent is called Scout. A person must never read its old name, in any language.
// Keys, saved card types and tool names may still carry it: only the words shown are checked.

import { describe, expect, it } from 'bun:test';
import { LIVE_CATALOG } from '@continuum/contracts';
import { Glob } from 'bun';

const RETIRED = /watchm[ae]n/i;
const ROOT = new URL('../../', import.meta.url).pathname;

function wordsIn(value: unknown, path: string): { path: string; text: string }[] {
  if (typeof value === 'string') return [{ path, text: value }];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => wordsIn(child, `${path}.${key}`));
}

describe('retired product names', () => {
  it('no message in any language says Watchman', async () => {
    const files = [...new Glob('messages/**/*.json').scanSync(ROOT)];
    expect(files.length).toBeGreaterThan(10);
    const found: string[] = [];
    for (const file of files) {
      const words = wordsIn(await Bun.file(`${ROOT}${file}`).json(), file);
      found.push(...words.filter(({ text }) => RETIRED.test(text)).map(({ path }) => path));
    }
    expect(found).toEqual([]);
  });

  it('no Live card is titled Watchman', () => {
    const titles = LIVE_CATALOG.flatMap((entry) => wordsIn(entry.title, entry.type));
    expect(titles.length).toBeGreaterThan(10);
    expect(titles.filter(({ text }) => RETIRED.test(text))).toEqual([]);
  });

  it('no hand-written copy file says Watchman', async () => {
    const files = [...new Glob('src/**/{copy,errorCopy,actionCopy}.ts').scanSync(ROOT)];
    expect(files.length).toBeGreaterThan(3);
    const found: string[] = [];
    for (const file of files) {
      const source = await Bun.file(`${ROOT}${file}`).text();
      for (const [line] of source.matchAll(/(['"`])(?:(?!\1).)*Watchm[ae]n(?:(?!\1).)*\1/g)) {
        found.push(`${file}: ${line}`);
      }
    }
    expect(found).toEqual([]);
  });
});

// Owner rule M12 (2026-12-31): the menu entry and the way to the chat page say «Chat»; the
// assistant still signs, speaks and authors as Jaina everywhere else.
describe('Chat names the page, Jaina stays the speaker', () => {
  it('the chat page and the links that open it say Chat', async () => {
    const { jainaPageCopy } = await import('@/components/jaina/copy');
    const { chatCopy } = await import('@/components/live/composer/copy');
    expect([jainaPageCopy('es').title, jainaPageCopy('en').title]).toEqual(['Chat', 'Chat']);
    expect([chatCopy('es').openInJaina, chatCopy('en').openInJaina]).toEqual(['Abrir en Chat', 'Open in Chat']);
    for (const locale of ['en', 'es', 'pt-BR']) {
      const messages = await Bun.file(`${ROOT}messages/dashboard/${locale}.json`).json();
      expect(messages.live_sessions_open_jaina).toContain('Chat');
    }
  });

  it('the assistant still introduces itself and its work as Jaina', async () => {
    const { jainaPageCopy } = await import('@/components/jaina/copy');
    expect(jainaPageCopy('es').skillsTitle).toContain('Jaina');
    expect(jainaPageCopy('en').skillsTitle).toContain('Jaina');
    const messages = await Bun.file(`${ROOT}messages/dashboard/es.json`).json();
    expect(messages.live_origin_jaina).toBe('Jaina');
  });
});
