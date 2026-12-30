// Reads and writes the objectives each brand's Home leads with (brand_profiles.home_profiles).
// A brand without the table or without a row is a normal state: the Home infers objectives
// from the account's results, so a failed read degrades to "no saved objectives", never to an error.
import { claimsIdentityOf } from '@/lib/auth/claims';
import 'server-only';

import {
  type HomeObjective,
  type HomeProfileRow,
  homeObjectiveListSchema,
  homeProfileRowSchema,
  type LiveLocale,
} from '@continuum/contracts';
import { readBrandLocale } from '@/lib/live/readerLocale.server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const TABLE = 'home_profiles';

export type HomeObjectivesFailure =
  | 'invalid'
  | 'one_primary'
  | 'not_switched_on'
  | 'save'
  | 'reset';

// A failed save is told in a toast on the brand's Home, so in the brand's language like the rest
// of it (2026-12-30: a Spanish brand's Home spoke English).
const FAILURES: Record<LiveLocale, Record<HomeObjectivesFailure, string>> = {
  es: {
    invalid: 'Revisa tus metas: hay un dato que no es válido.',
    one_primary: 'Solo una meta puede ser la principal.',
    not_switched_on: 'Guardar metas aún no está activado en este espacio de trabajo.',
    save: 'No se pudieron guardar tus metas. Inténtalo de nuevo.',
    reset: 'No se pudieron restablecer tus metas. Inténtalo de nuevo.',
  },
  en: {
    invalid: 'Invalid objectives.',
    one_primary: 'Only one objective can be primary.',
    not_switched_on: 'Saving goals is not switched on for this workspace yet.',
    save: 'Could not save your goals. Try again.',
    reset: 'Could not reset your goals. Try again.',
  },
};

export function homeObjectivesFailureMessage(
  failure: HomeObjectivesFailure,
  language: LiveLocale,
): string {
  return FAILURES[language][failure];
}

async function failureFor(brandId: string, failure: HomeObjectivesFailure) {
  return {
    ok: false as const,
    message: homeObjectivesFailureMessage(failure, await readBrandLocale(brandId)),
  };
}

export async function loadHomeProfileRows(brandId: string): Promise<HomeProfileRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .schema('brand_profiles')
    .from(TABLE)
    .select('brand_id, scope, objectives, source, updated_at')
    .eq('brand_id', brandId);

  if (error) {
    console.warn('[loadHomeProfileRows] read failed; the Home infers objectives instead', {
      brandId,
      code: error.code,
    });
    return [];
  }

  const rows: HomeProfileRow[] = [];
  for (const raw of data ?? []) {
    const parsed = homeProfileRowSchema.safeParse(raw);
    if (parsed.success) rows.push(parsed.data);
  }
  return rows;
}

export type SaveHomeObjectivesResult = { ok: true } | { ok: false; message: string };

export async function saveHomeObjectives(input: {
  brandId: string;
  scope: string;
  objectives: HomeObjective[];
}): Promise<SaveHomeObjectivesResult> {
  const objectives = homeObjectiveListSchema.safeParse(input.objectives);
  if (!objectives.success) {
    // The list's one rule of its own (a single primary) is the only custom issue it raises.
    const onePrimary = objectives.error.issues.some((issue) => issue.code === 'custom');
    return failureFor(input.brandId, onePrimary ? 'one_primary' : 'invalid');
  }

  const supabase = await createSupabaseServerClient();
  const viewer = await claimsIdentityOf(supabase);
  const { error } = await supabase
    .schema('brand_profiles')
    .from(TABLE)
    .upsert(
      {
        brand_id: input.brandId,
        scope: input.scope,
        objectives: objectives.data,
        source: 'user',
        updated_by: viewer?.id ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'brand_id,scope' },
    );

  if (error) {
    console.error('[saveHomeObjectives] upsert failed', {
      brandId: input.brandId,
      code: error.code,
    });
    return failureFor(input.brandId, error.code === '42P01' ? 'not_switched_on' : 'save');
  }
  return { ok: true };
}

export async function resetHomeObjectives(input: {
  brandId: string;
  scope: string;
}): Promise<SaveHomeObjectivesResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .schema('brand_profiles')
    .from(TABLE)
    .delete()
    .eq('brand_id', input.brandId)
    .eq('scope', input.scope);
  if (error) {
    console.error('[resetHomeObjectives] delete failed', {
      brandId: input.brandId,
      code: error.code,
    });
    return failureFor(input.brandId, 'reset');
  }
  return { ok: true };
}
