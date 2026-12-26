import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Glob } from 'bun';
import { isSectionKey } from './sections';

// Every in-app link into Settings must name a section that exists. Before sections had their own
// URLs, `?section=brand` silently opened General; this test is what would have caught it.
const SRC = path.resolve(import.meta.dir, '../../../');
const SELF = path.relative(SRC, import.meta.path);
// The index page is the one place that still reads the legacy `?section=` form, for backend
// return URLs and sent emails.
const LEGACY_READERS = new Set([
  'app/[locale]/(post-auth)/settings/page.tsx',
  'components/settings/shell/sections.ts',
  'components/settings/shell/sections.test.ts',
]);

// Redirects in next.config.ts run before any page, so a stale one there shadows a section route.
const CONFIG_FILES = ['../next.config.ts'];

function sourceFiles(): string[] {
  return [...new Glob('**/*.{ts,tsx}').scanSync({ cwd: SRC }), ...CONFIG_FILES].filter(
    (file) => file !== SELF && !file.endsWith('.generated.json'),
  );
}

describe('links into Settings', () => {
  const files = sourceFiles().map((file) => ({
    file,
    text: readFileSync(path.join(SRC, file), 'utf8'),
  }));

  it('scans the app source', () => {
    expect(files.length).toBeGreaterThan(500);
  });

  it('name only sections in the registry', () => {
    const unknown: string[] = [];
    for (const { file, text } of files) {
      for (const match of text.matchAll(/["'`]\/settings\/([a-z][a-z-]*)/g)) {
        if (!isSectionKey(match[1]) && !LEGACY_READERS.has(file))
          unknown.push(`${file}: /settings/${match[1]}`);
      }
    }
    expect(unknown).toEqual([]);
  });

  it('use /settings/<section>, not the old ?section= query', () => {
    const legacy = files
      .filter(({ file, text }) => !LEGACY_READERS.has(file) && /\/settings\?section=/.test(text))
      .map(({ file }) => file);
    expect(legacy).toEqual([]);
  });
});
