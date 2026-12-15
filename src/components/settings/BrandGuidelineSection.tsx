import { type BrandGuidelineSources, readBrandGuidelineSources } from '@continuum/contracts';
import { revalidatePath, updateTag } from 'next/cache';
import type { useTranslations } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { tags } from '@/lib/cache/tags';
import { getFunctionsInvokeErrorMessage } from '@/lib/supabase/functions-errors';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  RegenerateGuidelineButton,
  RestoreGuidelineVersionButton,
} from './RegenerateGuidelineButton';

interface BrandGuidelineSectionProps {
  brandId: string;
}

type GuidelineRow = {
  id: string;
  purpose: string;
  notes: string | null;
  status: string;
  version: number;
  colors: Record<string, unknown> | null;
  logo: Record<string, unknown> | null;
  typography: Record<string, unknown> | null;
  stationery: Record<string, unknown> | null;
  style_design: Record<string, unknown> | null;
  verbal_identity: Record<string, unknown> | null;
  sources: unknown;
  created_at: string;
  updated_at: string;
};

type GuidelineVersionRow = Pick<
  GuidelineRow,
  'id' | 'version' | 'colors' | 'sources' | 'created_at'
>;

const PREVIOUS_VERSIONS_SHOWN = 10;

/**
 * Brings an earlier guideline version back as the new current version (the confirm half of
 * preview → confirm; the dialog in RestoreGuidelineVersionButton is the preview). Runs as the
 * signed-in user, so the brand's guideline policies decide who may restore.
 */
async function restoreGuidelineVersionAction(
  brandId: string,
  guidelineId: string,
): Promise<{ guidelineId?: string; version?: number }> {
  'use server';
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.functions.invoke<{
    guidelineId?: string;
    version?: number;
  }>('generate_brand_guideline', {
    body: { brandId, action: 'restore', guidelineId },
  });
  if (error) {
    const message = await getFunctionsInvokeErrorMessage(error);
    throw new Error(message ?? 'Failed to restore the brand guideline');
  }
  updateTag(tags.brandGuidelines(brandId));
  revalidatePath('/settings', 'page');
  return data ?? {};
}

export async function BrandGuidelineSection({ brandId }: BrandGuidelineSectionProps) {
  const [uiLocale, tUi] = await Promise.all([getLocale(), getTranslations('settings')]);

  const supabase = await createSupabaseServerClient();

  const { data: guideline } = await supabase
    .schema('brand_profiles')
    .from('brand_guidelines')
    .select(
      'id, purpose, notes, status, version, colors, logo, typography, stationery, style_design, verbal_identity, sources, created_at, updated_at',
    )
    .eq('brand_id', brandId)
    .neq('status', 'archived')
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle<GuidelineRow>();

  const { data: previousRows } = await supabase
    .schema('brand_profiles')
    .from('brand_guidelines')
    .select('id, version, colors, sources, created_at')
    .eq('brand_id', brandId)
    .eq('purpose', guideline?.purpose ?? 'general')
    .eq('status', 'archived')
    .order('version', { ascending: false })
    .limit(PREVIOUS_VERSIONS_SHOWN);
  const previousVersions = (previousRows ?? []) as GuidelineVersionRow[];

  const { data: report } = await supabase
    .schema('brand_profiles')
    .from('brand_reports')
    .select('id')
    .eq('brand_profile_id', brandId)
    .eq('active', true)
    .limit(1)
    .maybeSingle();

  // The same rule the generate function's guard applies: only curated documents still being
  // processed block regeneration; archived, errored or chat-only uploads never do.
  const { count: nonReadyCount } = await supabase
    .schema('brand_profiles')
    .from('brand_documents')
    .select('id', { count: 'exact', head: true })
    .eq('brand_id', brandId)
    .eq('retention', 'permanent')
    .is('archived_at', null)
    .not('progress_step', 'in', '("ready","error")');

  const hasReport = Boolean(report);
  const docsReady = (nonReadyCount ?? 0) === 0;
  const blockReason = !hasReport ? tUi('m_63ae97118b') : !docsReady ? tUi('m_25a3ac58fc') : null;
  const formatDate = (iso: string) => new Date(iso).toLocaleDateString(uiLocale);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-medium text-foreground">
            {guideline
              ? tUi('m_240aa874d0', { v0: String(guideline.version) })
              : tUi('m_03693dc0e0')}
          </div>
          <p className="text-xs text-muted-foreground">
            {guideline
              ? tUi('m_9aebac6f79', {
                  v0: String(guideline.status),
                  v1: formatDate(guideline.updated_at),
                })
              : tUi('m_48e9f7eef1')}
          </p>
        </div>
        <RegenerateGuidelineButton
          brandId={brandId}
          disabled={!!blockReason}
          blockReason={blockReason}
        />
      </div>
      {guideline ? (
        <>
          <GuidelineSourcesLine
            sources={readBrandGuidelineSources(guideline.sources)}
            label={tUi('guidelineBuiltFrom')}
            describe={(sources) => describeSources(sources, tUi)}
            unknown={tUi('guidelineSourcesUnknown')}
          />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <GuidelineCard heading={tUi('m_70440046a3')} body={guideline.notes ?? '—'} />
            <GuidelineCard heading={tUi('m_88d5e4cac1')} body={summarize(guideline.colors)} />
            <GuidelineCard heading={tUi('m_f4beb9af58')} body={summarize(guideline.typography)} />
            <GuidelineCard heading={tUi('m_83fce83274')} body={summarize(guideline.logo)} />
            <GuidelineCard heading={tUi('m_288f4bd009')} body={summarize(guideline.style_design)} />
            <GuidelineCard
              heading={tUi('m_1a83d154e6')}
              body={summarize(guideline.verbal_identity)}
            />
          </div>
          {previousVersions.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {tUi('guidelineVersionsTitle')}
              </div>
              <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
                {previousVersions.map((row) => {
                  const sources = readBrandGuidelineSources(row.sources);
                  return (
                    <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm text-foreground">
                          {tUi('guidelineVersionLine', {
                            version: String(row.version),
                            date: formatDate(row.created_at),
                          })}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {guidelineHexes(row.colors).map((hex) => (
                            <span
                              key={hex}
                              title={hex}
                              className="h-3.5 w-3.5 rounded-sm border border-gray-200"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                          <span className="truncate text-xs text-muted-foreground">
                            {sources
                              ? describeSources(sources, tUi)
                              : tUi('guidelineSourcesUnknown')}
                          </span>
                        </div>
                      </div>
                      <RestoreGuidelineVersionButton
                        brandId={brandId}
                        guidelineId={row.id}
                        version={row.version}
                        currentVersion={guideline.version}
                        restoreAction={restoreGuidelineVersionAction}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </>
      ) : (
        <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50/50 px-4 py-6 text-center text-sm text-muted-foreground">
          {blockReason ?? tUi('m_bc8a2b2b84')}
        </p>
      )}
    </div>
  );
}

type SettingsTranslator = ReturnType<typeof useTranslations<'settings'>>;

/** Which inputs built this version, in the order they rank: brand.md first. */
function describeSources(sources: BrandGuidelineSources, tUi: SettingsTranslator): string {
  const parts: string[] = [];
  if (sources.brand_md.used) {
    const kept = [...sources.brand_md.colors, ...sources.brand_md.fonts];
    parts.push(
      tUi(
        sources.brand_md.origin === 'edited'
          ? 'guidelineSourceBrandMdEdited'
          : 'guidelineSourceBrandMdGenerated',
      ) + (kept.length ? ` (${tUi('guidelineSourceKept', { values: kept.join(', ') })})` : ''),
    );
  }
  if (sources.brand_report.used) parts.push(tUi('guidelineSourceReport'));
  if (sources.documents.count > 0) {
    parts.push(tUi('guidelineSourceDocuments', { count: sources.documents.count }));
  }
  if (sources.onboarding.used) parts.push(tUi('guidelineSourceOnboarding'));
  if (sources.restored_from) {
    parts.push(tUi('guidelineSourceRestored', { version: String(sources.restored_from.version) }));
  }
  return parts.join(' · ');
}

function GuidelineSourcesLine({
  sources,
  label,
  describe,
  unknown,
}: {
  sources: BrandGuidelineSources | null;
  label: string;
  describe: (sources: BrandGuidelineSources) => string;
  unknown: string;
}) {
  return (
    <p className="text-xs text-muted-foreground" data-testid="guideline-sources">
      <span className="font-medium text-foreground">{label}:</span>{' '}
      {sources ? describe(sources) : unknown}
    </p>
  );
}

function GuidelineCard({ heading, body }: { heading: string; body: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {heading}
      </div>
      <p className="mt-1 text-sm text-foreground whitespace-pre-line line-clamp-6">{body}</p>
    </div>
  );
}

/** The hex values a version's colours carry, deduplicated, for its swatch row. */
function guidelineHexes(colors: Record<string, unknown> | null): string[] {
  const found = JSON.stringify(colors ?? {}).match(/#[0-9a-fA-F]{6}\b/g) ?? [];
  return [...new Set(found.map((hex) => hex.toLowerCase()))].slice(0, 8);
}

function summarize(value: Record<string, unknown> | null | undefined): string {
  if (!value || Object.keys(value).length === 0) return '—';
  const entries = Object.entries(value)
    .slice(0, 6)
    .map(([k, v]) => {
      const display = typeof v === 'string' ? v : JSON.stringify(v);
      return `${k}: ${truncate(display, 80)}`;
    });
  return entries.join('\n');
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}
