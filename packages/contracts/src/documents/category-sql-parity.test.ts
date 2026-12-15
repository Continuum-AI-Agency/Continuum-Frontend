import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fixtureRoot } from '../test-fixture-root';
import { DOCUMENT_CATEGORY_VALUES } from './category';

/**
 * A document category lives in three places that nothing type-checks against each other: this
 * package, the `embed_document` edge function's own zod enum (Deno cannot import this package),
 * and the CHECK constraints on `brand_documents` and `brand_document_chunks`. Chunks inherit the
 * document's category, so a value the chunk constraint rejects fails the whole embed with
 * CHUNK_INSERT_FAILED (design_system did, 2026-11-04). Adding a category means all four change.
 */
const quotedValues = (source: string) =>
  [...source.matchAll(/'([a-z_]+)'/g)].map((match) => match[1] as string).sort();

describe.skipIf(!fixtureRoot)('document category parity', () => {
  const read = (path: string) => {
    if (!fixtureRoot) throw new Error('Missing contract fixture root');
    return readFileSync(resolve(fixtureRoot, path), 'utf8');
  };
  const expected = [...DOCUMENT_CATEGORY_VALUES].sort();

  it('embed_document accepts exactly the contract categories', () => {
    const enumBlock = read('supabase/functions/embed_document/index.ts').match(
      /category:\s*z\s*\.enum\(\[([\s\S]*?)\]\)/,
    );
    expect(enumBlock).not.toBeNull();
    expect(quotedValues(enumBlock?.[1] ?? '')).toEqual(expected);
  });

  it.each([
    ['brand_documents_category_check', 'supabase/migrations/20260806202340_brand_design_systems.sql'],
    [
      'brand_document_chunks_category_check',
      'supabase/migrations/20261120170556_brand_document_chunks_allow_design_system_category.sql',
    ],
  ])('%s (latest definition) allows exactly the contract categories', (constraint, migration) => {
    const definition = read(migration).match(
      new RegExp(`add constraint ${constraint}\\s+check \\(category in \\(([\\s\\S]*?)\\)\\)`),
    );
    expect(definition).not.toBeNull();
    expect(quotedValues(definition?.[1] ?? '')).toEqual(expected);
  });
});
