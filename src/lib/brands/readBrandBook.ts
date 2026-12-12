import { type BrandBookResponse, brandBookResponseSchema } from '@continuum/contracts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/types';

// The one Brand Book read, shared by the browser (canvas) and the server (Settings). It reads
// brand_profiles.brand_book directly under the caller's JWT: RLS (brand_book_select_members →
// has_brand_access) is the authorization, exactly as it was inside the get-brand-book edge
// function, which only added a cold start in front of this select.
//
// No row means "not assembled yet" OR an RLS denial; both resolve to an empty book
// (present:false), never an error, so the viewer renders a clean state. Back-compat top-level
// fields (composite/brand_md/brand_tokens/documents) are hydrated from assembled.report so older
// readers keep working.

type AssembledReport = {
  composite?: Record<string, unknown> | null;
  brand_md?: string | null;
  brand_tokens?: unknown;
  brand_md_is_edited?: boolean | null;
};

type AssembledBook = { documents?: unknown[]; report?: AssembledReport | null };

export function brandBookFromRow(
  brandId: string,
  row: { status: string | null; assembled: unknown; refreshed_at: string | null } | null,
): unknown {
  if (!row) return { brand_id: brandId, status: 'assembling', present: false, documents: [] };
  const status = row.status ?? 'assembling';
  const assembled = (row.assembled ?? {}) as AssembledBook;
  const report = assembled.report ?? {};
  const composite = report.composite ?? null;
  return {
    brand_id: brandId,
    status,
    present: status === 'ready',
    refreshed_at: row.refreshed_at ?? null,
    stale: false,
    assembled,
    composite,
    summary_markdown: (composite?.summary_markdown as string | null | undefined) ?? null,
    brand_md: report.brand_md ?? null,
    brand_tokens: report.brand_tokens ?? null,
    brand_md_is_edited: report.brand_md_is_edited ?? false,
    documents: Array.isArray(assembled.documents) ? assembled.documents : [],
  };
}

/** Null only on a transport error or a schema mismatch; "not built yet" is a valid envelope. */
export async function readBrandBook(
  supabase: SupabaseClient<Database>,
  brandId: string,
): Promise<BrandBookResponse | null> {
  const { data, error } = await supabase
    .schema('brand_profiles')
    .from('brand_book')
    .select('status, assembled, refreshed_at')
    .eq('brand_id', brandId)
    .maybeSingle();
  if (error) {
    console.error(`[brandBook] brand_book read failed for ${brandId}`, error);
    return null;
  }
  const parsed = brandBookResponseSchema.safeParse(brandBookFromRow(brandId, data));
  if (!parsed.success) {
    console.error(`[brandBook] invalid brand_book row for ${brandId}`, parsed.error.issues);
    return null;
  }
  return parsed.data;
}
