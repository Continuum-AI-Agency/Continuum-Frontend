import { describe, expect, test } from 'bun:test';
import { readLoginParams } from './loginParams';

describe('readLoginParams', () => {
  test('an empty query asks for nothing', () => {
    expect(readLoginParams('')).toEqual({ redirectTo: undefined, errorKey: undefined });
  });

  test('keeps a redirect on this site, query included', () => {
    expect(readLoginParams('?redirectTo=%2Fsettings%2Fbilling%3Ffrom%3D%2Fjaina').redirectTo).toBe(
      '/settings/billing?from=/jaina',
    );
  });

  test.each(['https://evil.test', '//evil.test', '/\\evil.test', 'evil', ''])(
    'drops a redirect that leaves the site: %p',
    (target) => {
      expect(
        readLoginParams(`?redirectTo=${encodeURIComponent(target)}`).redirectTo,
      ).toBeUndefined();
    },
  );

  test('an invite wins over redirectTo and needs both halves', () => {
    expect(readLoginParams('?token=t1&brand=b1&redirectTo=%2Fjaina').redirectTo).toBe(
      '/invite/callback?token=t1&brand=b1',
    );
    expect(readLoginParams('?token=t1&redirectTo=%2Fjaina').redirectTo).toBe('/jaina');
  });

  test('names only the errors it knows', () => {
    expect(readLoginParams('?error=link_used').errorKey).toBe('linkUsed');
    expect(readLoginParams('?error=toString').errorKey).toBeUndefined();
  });
});
