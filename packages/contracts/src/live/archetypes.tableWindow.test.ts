import { describe, expect, it } from 'bun:test';
import { tableDataSchema } from './archetypes';

// ML3 a (owner 2027-01-01): Canales pagos reads 30 days by default. The channels table names the
// window it was read over, so the tab's opening says the window the rows stand on, not a default.
describe('a table names the window it was read over', () => {
  const columns = [{ key: 'platform', label: 'Canal', kind: 'text' as const }];

  it('keeps the window a table was read over', () => {
    expect(tableDataSchema.parse({ columns, rows: [], window: 'd30' }).window).toBe('d30');
  });

  it('a table that names none still parses, with no window', () => {
    expect(tableDataSchema.parse({ columns, rows: [] }).window).toBeUndefined();
  });

  it('refuses an empty window', () => {
    expect(tableDataSchema.safeParse({ columns, rows: [], window: '' }).success).toBe(false);
  });
});
