import { describe, expect, it } from 'bun:test';
import { parseTagsParam } from '@continuum/contracts';
import { buildLibraryQuery } from '../filters';

describe('buildLibraryQuery tags param', () => {
  it('joins tags comma-separated', () => {
    const sp = buildLibraryQuery({ brandId: 'b', tags: ['sunset', 'ocean'] });
    expect(sp.get('tags')).toBe('sunset,ocean');
  });

  it('omits empty or null tags', () => {
    expect(buildLibraryQuery({ brandId: 'b', tags: [] }).has('tags')).toBe(false);
    expect(buildLibraryQuery({ brandId: 'b', tags: null }).has('tags')).toBe(false);
    expect(buildLibraryQuery({ brandId: 'b' }).has('tags')).toBe(false);
  });

  it("round-trips through the routes' tags parser", () => {
    const sp = buildLibraryQuery({ brandId: 'b', tags: ['a', 'b'] });
    expect(parseTagsParam(sp.get('tags'))).toEqual(['a', 'b']);
  });
});
