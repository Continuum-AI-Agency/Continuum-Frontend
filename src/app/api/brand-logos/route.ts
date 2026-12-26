import { NextResponse } from 'next/server';
import { claimsIdentityOf } from '@/lib/auth/claims';
import { logoUrlFor } from '@/lib/brands/brand-logo-url.server';
import { brandLogosRequestSchema } from '@/lib/brands/brand-logos';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Logo URLs for the brand menus, which the shell no longer signs on every render. Every id is
 * checked against the caller's own memberships first; one they do not belong to (a pending invite
 * included) is left out of the answer, exactly like a brand that has no logo.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const user = await claimsIdentityOf(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = brandLogosRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid brand ids' }, { status: 400 });

  const db = supabase.schema('brand_profiles');
  const memberships = await db
    .from('permissions')
    .select('brand_profile_id')
    .eq('user_id', user.id)
    .in('brand_profile_id', parsed.data.brandIds);
  if (memberships.error) {
    console.error('[brand-logos] membership read failed', memberships.error);
    return NextResponse.json({ error: 'Could not read the brands' }, { status: 500 });
  }
  const permittedIds = memberships.data.map((row) => row.brand_profile_id);
  if (permittedIds.length === 0) return NextResponse.json({ logos: {} });

  const brands = await db
    .from('brand_profiles')
    .select('id, logo_path, updated_at')
    .in('id', permittedIds)
    .eq('active', true);
  if (brands.error) {
    console.error('[brand-logos] brand read failed', brands.error);
    return NextResponse.json({ error: 'Could not read the brands' }, { status: 500 });
  }

  const entries = await Promise.all(
    brands.data.map(async ({ id, logo_path: path, updated_at: updatedAt }) => {
      const url = path ? await logoUrlFor(supabase, user.id, { path, updatedAt }) : null;
      return url ? [[id, url] as const] : [];
    }),
  );
  return NextResponse.json({ logos: Object.fromEntries(entries.flat()) });
}
