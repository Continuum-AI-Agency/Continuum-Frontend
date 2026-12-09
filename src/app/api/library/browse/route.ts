import { claimsIdentityOf } from '@/lib/auth/claims';
import { libraryBrowseQuerySchema } from '@continuum/contracts';
import { NextResponse } from 'next/server';
import { parseFieldFiltersParam } from '@/lib/library/customFields';
import { callerHasBrandAccess } from '@/lib/media/brand-access.server';
import { fetchLibraryBrowsePage } from '@/lib/media/browse.server';
import { libraryBrowseExtrasFromParams, parseTagsParam } from '@/lib/media/filters';
import { requiredUpstream, upstreamStatus } from '@/lib/observability/upstream';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function optionalBoolean(value: string | null): boolean | null | undefined {
  if (value === null) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
}

export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const user = await claimsIdentityOf(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  // A malformed custom-field filter fails loudly: dropping it would widen the result.
  const fieldFilterParse = parseFieldFiltersParam(url.searchParams.get('fieldFilters'));
  if (!fieldFilterParse.ok) {
    return NextResponse.json({ error: fieldFilterParse.reason }, { status: 422 });
  }
  const parsed = libraryBrowseQuerySchema.safeParse({
    ...libraryBrowseExtrasFromParams((key) => url.searchParams.get(key)),
    reviewStateIds: parseTagsParam(url.searchParams.get('reviewStateIds')),
    fieldFilters: fieldFilterParse.filters,
    brandId: url.searchParams.get('brandId'),
    mediaType: url.searchParams.get('mediaType') ?? undefined,
    createdWith: parseTagsParam(url.searchParams.get('createdWith')),
    placements: parseTagsParam(url.searchParams.get('placements')),
    tags: parseTagsParam(url.searchParams.get('tags')),
    reviewStatuses: parseTagsParam(url.searchParams.get('reviewStatuses')),
    ownerIds: parseTagsParam(url.searchParams.get('ownerIds')),
    campaignIds: parseTagsParam(url.searchParams.get('campaignIds')),
    projectIds: parseTagsParam(url.searchParams.get('projectIds')),
    usageRights: parseTagsParam(url.searchParams.get('usageRights')),
    destination: url.searchParams.get('destination') ?? undefined,
    aspectRatios: parseTagsParam(url.searchParams.get('aspectRatios')),
    previewFrame: url.searchParams.get('frame') ?? undefined,
    collectionId: url.searchParams.get('collection') ?? url.searchParams.get('collectionId'),
    used: optionalBoolean(url.searchParams.get('used')),
    shared: optionalBoolean(url.searchParams.get('shared')),
    leadingOnly: optionalBoolean(url.searchParams.get('leadingOnly')) ?? undefined,
    templateOnly: optionalBoolean(url.searchParams.get('templateOnly')) ?? undefined,
    ratios: parseTagsParam(url.searchParams.get('ratios')),
    fonts: parseTagsParam(url.searchParams.get('fonts')),
    search: url.searchParams.get('search') ?? undefined,
    sort: url.searchParams.get('sort') ?? undefined,
    performanceWindow: url.searchParams.get('performanceWindow') ?? undefined,
    layout: url.searchParams.get('layout') ?? undefined,
    sortFieldId: url.searchParams.get('sortField') ?? undefined,
    cursor: url.searchParams.get('cursor'),
    limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.message }, { status: 422 });
  }
  if (!(await callerHasBrandAccess(supabase, parsed.data.brandId))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    // Custom review states, custom-field filters (a smart collection's saved ones too) and
    // every range are predicates in the one browse RPC.
    return NextResponse.json(
      await requiredUpstream('library_browse', fetchLibraryBrowsePage(supabase, parsed.data), {
        route: '/api/library/browse',
        brandId: parsed.data.brandId,
      }),
    );
  } catch (error) {
    // The Postgres/PostgREST code (57014 is a statement timeout) is what tells one 500 from another.
    return NextResponse.json(
      { error: 'Query failed', upstreamStatus: upstreamStatus(error) },
      { status: 500 },
    );
  }
}
