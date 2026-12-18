// Every invented read a default panel shows fits its module's archetype, so the review harness
// never opens on a schema error, and every module there that names a creative carries a picture.

import { describe, expect, it } from 'bun:test';
import { STARTER_PANEL_KEYS, STARTER_PANEL_TYPES } from './__fixtures__/panels';
import { starterRead } from './__fixtures__/starterData';

describe('default panels’ invented reads', () => {
  it('each parses as its archetype, in both languages', () => {
    for (const key of STARTER_PANEL_KEYS)
      for (const type of STARTER_PANEL_TYPES[key])
        for (const locale of ['es', 'en'] as const)
          expect(() => starterRead(type, locale)).not.toThrow();
  });

  it('every creative the Creativos panel names comes with its picture', () => {
    for (const type of [
      'creative-scale-pause',
      'creative-life',
      'creative-angle-winners',
      'creative-hook-posts',
      'organic-reels-retention',
    ]) {
      const data = starterRead(type, 'es') as { items: { thumbnailUrl?: string | null }[] };
      expect(data.items.length).toBeGreaterThan(0);
      expect(data.items.every((item) => Boolean(item.thumbnailUrl))).toBe(true);
    }
  });
});
