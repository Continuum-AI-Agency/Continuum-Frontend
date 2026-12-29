import { describe, expect, it } from 'bun:test';
import { readdirSync } from 'node:fs';
import { isProtectedRoute } from './proxy-config';

// A signed-in page the proxy does not know still asks for a sign-in, but from inside the page: the
// visitor waits for a render first and then loses the address they came for.
describe('isProtectedRoute', () => {
  it('knows every signed-in folder', () => {
    const folders = readdirSync(new URL('./app/[locale]/(post-auth)', import.meta.url), {
      withFileTypes: true,
    }).filter((entry) => entry.isDirectory() && /^[a-z]/.test(entry.name));

    expect(folders.length).toBeGreaterThan(10);
    expect(folders.map((f) => f.name).filter((name) => !isProtectedRoute(`/${name}`))).toEqual([]);
  });

  it('leaves public pages alone, and matches whole segments', () => {
    for (const path of ['/', '/login', '/invite', '/share/abc', '/link/slack', '/dashboards']) {
      expect(isProtectedRoute(path)).toBe(false);
    }
    expect(isProtectedRoute('/library/folder')).toBe(true);
  });
});
