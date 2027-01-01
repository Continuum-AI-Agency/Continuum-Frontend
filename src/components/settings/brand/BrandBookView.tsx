'use client';
import { useLocale, useTranslations } from 'next-intl';

// The curated Brand Book surface: one cohesive, tabbed experience over the
// materialized book. Every piece is rendered as a designed component (color
// swatches, type specimens, voice/pillar chips, a readiness scorecard) — never a
// raw key:value dump. Data shapes come from @continuum/contracts; missing pieces
// degrade to an Empty state rather than an empty card.

import type {
  BrandBookResponse,
  BrandColorToken,
  BrandFontToken,
  BrandGuidelines,
  BrandMdTokens,
  BrandReportResult,
  DocumentCategory,
  ReadinessAnalysis,
} from '@continuum/contracts';
import { deriveReadinessSummary, readinessBandForScore } from '@continuum/contracts';
import type { ReactNode } from 'react';
import { categoryLabel } from '@/components/documents/types';
import {
  AudioLines,
  Check,
  ClipboardCheck,
  Compass,
  FileText,
  FolderOpen,
  Gauge,
  type IconComponent,
  Image as ImageIcon,
  ListChecks,
  Palette,
  PencilLine,
  Sparkles,
  Type,
  Users,
  X,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { BrandBookActions } from './BrandBookActions';
import { BrandDnaReanalyze } from './BrandDnaReanalyze';
import { BrandMdDirtyProvider } from './BrandMdDirtyContext';
import { BrandMdEditor } from './BrandMdEditor';
import { BrandScorecard } from './BrandScorecard';
import type { BrandBookGenerationPayload } from './brandBookGeneration';
import {
  type EditedStrategy,
  resolveColorTokens,
  resolveEditedStrategy,
  resolveFontTokens,
  withEditedGuidelines,
} from './brandBookIdentity';

type ReadinessBadge = { label: string; variant: 'default' | 'secondary' | 'outline' };

function readinessBadge(
  score: number,
  tUi: ReturnType<typeof useTranslations<'settings'>>,
): ReadinessBadge {
  const band = readinessBandForScore(score);
  if (band === 'ready') return { label: tUi('m_20c7c5522f'), variant: 'default' };
  if (band === 'developing') return { label: tUi('m_7903b5f5b9'), variant: 'secondary' };
  if (band === 'needs_work') return { label: tUi('m_eafabce9ae'), variant: 'outline' };
  return { label: tUi('m_db2c45d557'), variant: 'outline' };
}

function Chips({
  items,
  variant = 'secondary',
  className,
}: {
  items: readonly string[];
  variant?: 'secondary' | 'outline' | 'destructive';
  className?: string;
}) {
  if (items.length === 0) return null;
  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {items.map((item, i) => (
        <Badge key={`${item}-${i}`} variant={variant} className="font-normal">
          {item}
        </Badge>
      ))}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      {children}
    </div>
  );
}

function SectionCard({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: IconComponent;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-4 text-muted-foreground" aria-hidden />
          {title}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

function EmptyTab({
  icon: Icon,
  title,
  description,
}: {
  icon: IconComponent;
  title: string;
  description: string;
}) {
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

function ColorPalette({ colors }: { colors: BrandColorToken[] }) {
  const tUi = useTranslations('settings');

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {colors.map((token, i) => (
        <div key={`${token.value}-${i}`} className="overflow-hidden rounded-lg border">
          <div className="h-16 w-full" style={{ backgroundColor: token.value }} aria-hidden />
          <div className="flex flex-col gap-0.5 px-3 py-2">
            <span className="truncate text-sm font-medium">
              {token.name ?? token.role ?? tUi('m_1d0c8304ba')}
            </span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-mono uppercase">{token.value}</span>
              {token.role ? <span className="text-muted-foreground/70">· {token.role}</span> : null}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function TypeSpecimens({ fonts }: { fonts: BrandFontToken[] }) {
  const tUi = useTranslations('settings');

  return (
    <div className="flex flex-col gap-3">
      {fonts.map((font, i) => (
        <div
          key={`${font.family}-${i}`}
          className="flex items-center gap-4 rounded-lg border px-4 py-3"
        >
          <span className="text-3xl leading-none" style={{ fontFamily: font.family }} aria-hidden>
            {tUi('m_2813c80ab0')}
          </span>
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium" style={{ fontFamily: font.family }}>
              {font.family}
            </span>
            <span className="text-xs text-muted-foreground">
              {font.role ? <span className="capitalize">{font.role}</span> : tUi('m_eb29514de8')}
              {font.note ? tUi('m_2130fb1aa9', { v0: String(font.note) }) : ''}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function IdentityTab({
  tokens,
  composite,
  edited,
}: {
  tokens: BrandMdTokens | null;
  composite: BrandReportResult | null;
  edited: boolean;
}) {
  const tUi = useTranslations('settings');

  const colors = resolveColorTokens(tokens, composite, edited);
  const typography = resolveFontTokens(tokens, composite, edited);
  const voice = tokens?.voice ?? null;
  const personality = tokens?.personality ?? null;
  const imagery = tokens?.imagery ?? null;
  const hasIdentity = colors.length > 0 || typography.length > 0 || voice || personality || imagery;

  if (!hasIdentity) {
    return (
      <EmptyTab icon={Palette} title={tUi('m_13351499db')} description={tUi('m_bf3150f1fd')} />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {colors.length > 0 ? (
        <SectionCard icon={Palette} title={tUi('m_c1c32ec261')} description={tUi('m_a5e1f25c31')}>
          <ColorPalette colors={colors} />
        </SectionCard>
      ) : null}

      {typography.length > 0 ? (
        <SectionCard icon={Type} title={tUi('m_f4beb9af58')} description={tUi('m_be6071721a')}>
          <TypeSpecimens fonts={typography} />
        </SectionCard>
      ) : null}

      {voice ? (
        <SectionCard
          icon={AudioLines}
          title={tUi('m_3091c8446f')}
          description={tUi('m_816c666d70')}
        >
          {voice.tone ? (
            <Field label={tUi('m_376990dbb4')}>
              <p className="text-sm">{voice.tone}</p>
            </Field>
          ) : null}
          {voice.style ? (
            <Field label={tUi('m_99a0efc6cf')}>
              <p className="text-sm text-muted-foreground">{voice.style}</p>
            </Field>
          ) : null}
          {voice.power_verbs.length > 0 ? (
            <Field label={tUi('m_3841b59485')}>
              <Chips items={voice.power_verbs} />
            </Field>
          ) : null}
          {voice.banned_words.length > 0 ? (
            <Field label={tUi('m_33fc27cf0a')}>
              <Chips items={voice.banned_words} variant="outline" />
            </Field>
          ) : null}
        </SectionCard>
      ) : null}

      {personality &&
      (personality.archetype ||
        personality.traits.length > 0 ||
        personality.descriptors.length > 0) ? (
        <SectionCard icon={Sparkles} title={tUi('m_2981a38391')}>
          {personality.archetype ? (
            <Field label={tUi('m_85e8a71471')}>
              <p className="text-sm">{personality.archetype}</p>
            </Field>
          ) : null}
          {personality.traits.length > 0 ? (
            <Field label={tUi('m_d1a616085a')}>
              <Chips items={personality.traits} />
            </Field>
          ) : null}
          {personality.descriptors.length > 0 ? (
            <Field label={tUi('m_4b52e2ccdf')}>
              <Chips items={personality.descriptors} variant="outline" />
            </Field>
          ) : null}
        </SectionCard>
      ) : null}

      {imagery &&
      (imagery.creative_direction.length > 0 ||
        imagery.mood.length > 0 ||
        imagery.avoid.length > 0) ? (
        <SectionCard icon={ImageIcon} title={tUi('m_8e72e49ebf')} description={tUi('m_9494ad3317')}>
          {imagery.creative_direction.length > 0 ? (
            <Field label={tUi('m_fd8e45bac7')}>
              <ul className="flex list-disc flex-col gap-1 pl-4 text-sm text-muted-foreground">
                {imagery.creative_direction.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </Field>
          ) : null}
          {imagery.mood.length > 0 ? (
            <Field label={tUi('m_c16981e681')}>
              <Chips items={imagery.mood} />
            </Field>
          ) : null}
          {imagery.avoid.length > 0 ? (
            <Field label={tUi('m_33fc27cf0a')}>
              <Chips items={imagery.avoid} variant="outline" />
            </Field>
          ) : null}
        </SectionCard>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Strategy
// ---------------------------------------------------------------------------

function DoDontList({ dos, donts }: { dos: readonly string[]; donts: readonly string[] }) {
  const tUi = useTranslations('settings');

  if (dos.length === 0 && donts.length === 0) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {dos.length > 0 ? (
        <Field label={tUi('m_22bdf47be3')}>
          <ul className="flex flex-col gap-1.5">
            {dos.map((line, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </Field>
      ) : null}
      {donts.length > 0 ? (
        <Field label={tUi('m_bfed24b7dd')}>
          <ul className="flex flex-col gap-1.5">
            {donts.map((line, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <X className="mt-0.5 size-4 shrink-0 text-rose-500" aria-hidden />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </Field>
      ) : null}
    </div>
  );
}

function GuidelinesCard({ guidelines }: { guidelines: BrandGuidelines }) {
  const tUi = useTranslations('settings');

  const g = guidelines.messaging_guardrails;
  const hasGuardrails =
    g.required_themes.length > 0 ||
    g.avoid_themes.length > 0 ||
    g.banned_words.length > 0 ||
    g.preferred_terms.length > 0;
  const hasAny =
    guidelines.voice_rules.dos.length > 0 ||
    guidelines.voice_rules.donts.length > 0 ||
    guidelines.content_pillars.length > 0 ||
    guidelines.tonal_rules.length > 0 ||
    hasGuardrails;
  if (!hasAny) return null;

  return (
    <SectionCard icon={ListChecks} title={tUi('m_b6c982981c')} description={tUi('m_dcd225e120')}>
      <DoDontList dos={guidelines.voice_rules.dos} donts={guidelines.voice_rules.donts} />

      {guidelines.content_pillars.length > 0 ? (
        <Field label={tUi('m_c5a309f176')}>
          <div className="flex flex-col gap-1.5">
            {guidelines.content_pillars.map((p, i) => (
              <div key={i} className="text-sm">
                <span className="font-medium">{p.pillar}</span>
                <span className="text-muted-foreground"> — {p.description}</span>
              </div>
            ))}
          </div>
        </Field>
      ) : null}

      {guidelines.tonal_rules.length > 0 ? (
        <Field label={tUi('m_376990dbb4')}>
          <div className="flex flex-col gap-1">
            {guidelines.tonal_rules.map((t, i) => (
              <div key={i} className="text-sm">
                <span className="font-medium">{t.dimension}</span>
                <span className="text-muted-foreground"> — {t.guidance}</span>
              </div>
            ))}
          </div>
        </Field>
      ) : null}

      {hasGuardrails ? (
        <>
          <Separator />
          <div className="grid gap-3 sm:grid-cols-2">
            {g.required_themes.length > 0 ? (
              <Field label={tUi('m_8866c251da')}>
                <Chips items={g.required_themes} />
              </Field>
            ) : null}
            {g.avoid_themes.length > 0 ? (
              <Field label={tUi('m_3d4753ae2c')}>
                <Chips items={g.avoid_themes} variant="outline" />
              </Field>
            ) : null}
            {g.preferred_terms.length > 0 ? (
              <Field label={tUi('m_e3cd8ec172')}>
                <Chips items={g.preferred_terms} />
              </Field>
            ) : null}
            {g.banned_words.length > 0 ? (
              <Field label={tUi('m_7455fac9c6')}>
                <Chips items={g.banned_words} variant="destructive" />
              </Field>
            ) : null}
          </div>
        </>
      ) : null}
    </SectionCard>
  );
}

function StrategyTab({
  composite,
  edited,
}: {
  composite: BrandReportResult | null;
  edited: EditedStrategy;
}) {
  const tUi = useTranslations('settings');

  if (!composite) {
    return (
      <EmptyTab icon={Compass} title={tUi('m_b1a9a49c80')} description={tUi('m_7072199452')} />
    );
  }

  const understanding = composite.understanding;
  const audience = composite.structured.target_audience;
  const guidelines = withEditedGuidelines(composite.structured.guidelines, edited);
  const tone = edited.tone ?? understanding.tonal_signal;
  const positioning =
    edited.positioning !== undefined ? edited.positioning : understanding.positioning_thesis;
  const pillars = edited.pillars ?? understanding.brand_pillars ?? [];
  // brand.md carries no segments, so once the audience is edited the analysis's segments
  // describe the audience it replaced.
  const audienceEdited = edited.audience !== undefined && edited.audience !== audience.summary;
  const segments = audienceEdited ? [] : (audience.segments ?? []);
  const audienceSummary = edited.audience ?? audience.summary ?? null;

  return (
    <div className="flex flex-col gap-4">
      <SectionCard icon={Compass} title={tUi('m_86ba514122')} description={tUi('m_1c94705824')}>
        {positioning ? <p className="text-sm">{positioning}</p> : null}
        {pillars.length > 0 ? (
          <Field label={tUi('m_352c56ff4d')}>
            <Chips items={pillars} />
          </Field>
        ) : null}
        {tone ? (
          <Field label={tUi('m_aac6a2780a')}>
            <p className="text-sm text-muted-foreground">{tone}</p>
          </Field>
        ) : null}
      </SectionCard>

      {audienceSummary || segments.length > 0 ? (
        <SectionCard icon={Users} title={tUi('m_51d9934555')} description={tUi('m_78abed9169')}>
          {audienceSummary ? <p className="text-sm">{audienceSummary}</p> : null}
          {segments.length > 0 ? (
            <div className="flex flex-col gap-3">
              {segments.map((seg, i) => (
                <div key={`${seg.name}-${i}`} className="rounded-lg border px-3 py-2">
                  <div className="text-sm font-medium">{seg.name}</div>
                  {seg.jtbd ? (
                    <div className="text-xs text-muted-foreground">{seg.jtbd}</div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </SectionCard>
      ) : null}

      {guidelines ? <GuidelinesCard guidelines={guidelines} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Readiness
// ---------------------------------------------------------------------------

function ReadinessTab({
  composite,
  readiness,
  brandId,
}: {
  composite: BrandReportResult | null;
  readiness: ReadinessAnalysis | null;
  brandId: string;
}) {
  const tUi = useTranslations('settings');

  if (!readiness) {
    return <EmptyTab icon={Gauge} title={tUi('m_0ce22c5b26')} description={tUi('m_0ff797762b')} />;
  }
  const summary = deriveReadinessSummary(readiness);
  return (
    <div className="flex flex-col gap-4">
      {summary.top_blocker ? (
        <Card>
          <CardHeader>
            <CardTitle>{tUi('m_0b8cbf263e')}</CardTitle>
            <CardDescription>{summary.top_blocker}</CardDescription>
          </CardHeader>
          {summary.next_action ? (
            <CardContent>
              <Field label={tUi('m_d816c3c7c7')}>
                <p className="text-sm">{summary.next_action}</p>
              </Field>
            </CardContent>
          ) : null}
        </Card>
      ) : null}
      {composite ? <BrandScorecard result={{ ...composite, readiness }} brandId={brandId} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

type BookDocument = BrandBookResponse['documents'][number];

function DocumentsCard({ documents }: { documents: BookDocument[] }) {
  const tUi = useTranslations('settings');
  const tCommon = useTranslations('common');

  const byCategory = new Map<DocumentCategory, BookDocument[]>();
  for (const doc of documents) {
    const list = byCategory.get(doc.category) ?? [];
    list.push(doc);
    byCategory.set(doc.category, list);
  }
  return (
    <SectionCard icon={FolderOpen} title={tUi('m_70cd2e748f')} description={tUi('m_fc5051e023')}>
      <div className="flex flex-col gap-4">
        {[...byCategory.entries()].map(([category, docs]) => (
          <div key={category} className="flex flex-col gap-2">
            <Badge variant="outline" className="w-fit font-normal">
              {categoryLabel(category, tCommon)}
            </Badge>
            <ul className="flex flex-col gap-2">
              {docs.map((doc) => (
                <li key={doc.id} className="flex items-start gap-2 text-sm">
                  <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="flex flex-col">
                    <span>{doc.name}</span>
                    {doc.excerpt ? (
                      <span className="line-clamp-2 text-xs text-muted-foreground">
                        {doc.excerpt}
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}

function SourcesTab({
  documents,
  onboarding,
}: {
  documents: BookDocument[];
  onboarding: NonNullable<BrandBookResponse['assembled']>['onboarding'];
}) {
  const uiLocale = useLocale();

  const tUi = useTranslations('settings');

  const onboardingPresent = onboarding?.present ?? false;
  const manage = (
    <SectionCard
      icon={FolderOpen}
      title={tUi('brandDnaSourcesTitle')}
      description={tUi('brandDnaSourcesDescription')}
    >
      <div className="flex flex-wrap gap-2">
        <Link
          href="/settings/brand-intelligence#knowledge"
          className={buttonVariants({ variant: 'secondary', size: 'sm' })}
        >
          {tUi('brandDnaManageDocuments')}
        </Link>
      </div>
    </SectionCard>
  );
  if (documents.length === 0 && !onboardingPresent) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyTab icon={FolderOpen} title={tUi('m_1780c4a5f9')} description={tUi('m_1f67cf9a88')} />
        {manage}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {manage}
      {documents.length > 0 ? <DocumentsCard documents={documents} /> : null}
      <SectionCard
        icon={ClipboardCheck}
        title={tUi('m_f99bd73154')}
        description={tUi('m_fbc6617c65')}
      >
        <div className="flex items-center gap-2">
          <Badge variant={onboarding?.completed ? 'default' : 'secondary'}>
            {onboarding?.completed
              ? tUi('m_1798b3ba42')
              : onboardingPresent
                ? tUi('m_b6bd42e4e7')
                : tUi('m_db2c45d557')}
          </Badge>
          {onboarding?.completed_at ? (
            <span className="text-xs text-muted-foreground">
              {new Date(onboarding.completed_at).toLocaleDateString(uiLocale)}
            </span>
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

export function BrandBookView({
  brandBook,
  brandName,
  canEdit,
}: {
  brandBook: BrandBookResponse;
  brandName: string;
  canEdit: boolean;
}) {
  const uiLocale = useLocale();

  const tUi = useTranslations('settings');

  const tokens = brandBook.brand_tokens ?? null;
  const composite = brandBook.composite ?? null;
  const assembled = brandBook.assembled;
  const documents = (assembled?.documents ?? brandBook.documents) as BookDocument[];
  const onboarding = assembled?.onboarding ?? null;
  const palettePreview = resolveColorTokens(tokens, composite, brandBook.brand_md_is_edited).slice(
    0,
    6,
  );
  const primaryFont =
    resolveFontTokens(tokens, composite, brandBook.brand_md_is_edited)[0]?.family ?? null;
  // Readiness is stored on the report layer, not always inside the composite —
  // prefer whichever is present so the score shows in both places.
  const effectiveReadiness = composite?.readiness ?? assembled?.report?.readiness ?? null;
  const overall = effectiveReadiness?.overall_score ?? null;
  const badge = overall != null ? readinessBadge(overall, tUi) : null;

  return (
    <BrandMdDirtyProvider>
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle className="text-xl">{brandName}</CardTitle>
                <CardDescription>{tUi('m_c0f95dc9e4')}</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {badge ? <Badge variant={badge.variant}>{badge.label}</Badge> : null}
                <BrandBookActions brandBook={brandBook} brandName={brandName} canEdit={canEdit} />
              </div>
            </div>
          </CardHeader>
          {palettePreview.length > 0 || primaryFont ? (
            <CardContent>
              <div className="flex flex-wrap items-center gap-4">
                {palettePreview.length > 0 ? (
                  <div className="flex items-center gap-1.5">
                    {palettePreview.map((c, i) => (
                      <span
                        key={`${c.value}-${i}`}
                        role="img"
                        className="size-6 rounded-full border"
                        style={{ backgroundColor: c.value }}
                        title={c.name ?? c.value}
                        aria-label={c.name ?? c.value}
                      />
                    ))}
                  </div>
                ) : null}
                {primaryFont ? (
                  <span
                    className="text-sm text-muted-foreground"
                    style={{ fontFamily: primaryFont }}
                  >
                    {primaryFont}
                  </span>
                ) : null}
                {brandBook.refreshed_at ? (
                  <span className="ml-auto text-xs text-muted-foreground">
                    {tUi('m_c95815a044')}
                    {new Date(brandBook.refreshed_at).toLocaleDateString(uiLocale)}
                  </span>
                ) : null}
              </div>
            </CardContent>
          ) : null}
        </Card>

        <Tabs defaultValue="identity" className="gap-4">
          <TabsList className="flex-wrap">
            <TabsTrigger value="identity">{tUi('m_7e5a975b6a')}</TabsTrigger>
            <TabsTrigger value="strategy">{tUi('m_69fb26dda8')}</TabsTrigger>
            <TabsTrigger value="readiness">{tUi('m_6dc1222c37')}</TabsTrigger>
            <TabsTrigger value="sources">{tUi('m_2eb56be3c2')}</TabsTrigger>
            <TabsTrigger value="document">{tUi('m_e214b8a299')}</TabsTrigger>
          </TabsList>

          <TabsContent value="identity">
            <IdentityTab
              tokens={tokens}
              composite={composite}
              edited={brandBook.brand_md_is_edited}
            />
          </TabsContent>
          <TabsContent value="strategy">
            <StrategyTab
              composite={composite}
              edited={resolveEditedStrategy(brandBook.brand_md, brandBook.brand_md_is_edited)}
            />
          </TabsContent>
          <TabsContent value="readiness">
            <ReadinessTab
              composite={composite}
              readiness={effectiveReadiness}
              brandId={brandBook.brand_id}
            />
          </TabsContent>
          <TabsContent value="sources">
            <SourcesTab documents={documents} onboarding={onboarding} />
          </TabsContent>
          <TabsContent value="document">
            <SectionCard
              icon={FileText}
              title={tUi('m_4733a831b3')}
              description={tUi('m_5a4995717a')}
            >
              <BrandMdEditor
                brandId={brandBook.brand_id}
                initialBrandMd={brandBook.brand_md}
                isEdited={brandBook.brand_md_is_edited}
                version={brandBook.assembled?.report?.brand_md_version ?? null}
                canEdit={canEdit}
              />
            </SectionCard>
          </TabsContent>
        </Tabs>
      </div>
    </BrandMdDirtyProvider>
  );
}

const BRAND_DNA_EDITOR_ID = 'brand-dna-editor';

export function BrandDnaPanel({
  brandBook,
  canEdit,
  reanalysisPayload,
}: {
  brandBook: BrandBookResponse;
  canEdit: boolean;
  // Null when the viewer cannot start a run (no session user), which hides re-analysis.
  reanalysisPayload: BrandBookGenerationPayload | null;
}) {
  const tUi = useTranslations('settings');

  const composite = brandBook.composite ?? null;
  const tokens = brandBook.brand_tokens ?? null;
  const website =
    composite?.structured.website?.website_url ?? composite?.brand_profile.website_url ?? null;
  return (
    <BrandMdDirtyProvider>
      <div className="flex flex-col gap-4">
        {canEdit ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                const editor = document.getElementById(BRAND_DNA_EDITOR_ID);
                editor?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                editor?.focus({ preventScroll: true });
              }}
            >
              <PencilLine className="size-4" aria-hidden />
              {tUi('brandDnaEdit')}
            </Button>
            {reanalysisPayload ? (
              <BrandDnaReanalyze
                brandId={brandBook.brand_id}
                payload={reanalysisPayload}
                currentWebsite={website}
                editedBrandMd={brandBook.brand_md_is_edited ? brandBook.brand_md : null}
                documents={readyDocuments(brandBook)}
                refreshedAt={brandBook.refreshed_at}
              />
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{tUi('brandDnaReadOnly')}</p>
        )}
        <IdentityTab tokens={tokens} composite={composite} edited={brandBook.brand_md_is_edited} />
        <StrategyTab
          composite={composite}
          edited={resolveEditedStrategy(brandBook.brand_md, brandBook.brand_md_is_edited)}
        />
        <div id={BRAND_DNA_EDITOR_ID} tabIndex={-1} className="scroll-mt-4 outline-none">
          <SectionCard
            icon={FileText}
            title={tUi('m_fef5aa706d')}
            description={tUi('m_0a76f0c4c5')}
          >
            <BrandMdEditor
              brandId={brandBook.brand_id}
              initialBrandMd={brandBook.brand_md}
              isEdited={brandBook.brand_md_is_edited}
              version={brandBook.assembled?.report?.brand_md_version ?? null}
              canEdit={canEdit}
            />
          </SectionCard>
        </div>
      </div>
    </BrandMdDirtyProvider>
  );
}

export function BrandReadinessPanel({ brandBook }: { brandBook: BrandBookResponse }) {
  const composite = brandBook.composite ?? null;
  const readiness = composite?.readiness ?? brandBook.assembled?.report?.readiness ?? null;
  return <ReadinessTab composite={composite} readiness={readiness} brandId={brandBook.brand_id} />;
}

function bookDocuments(brandBook: BrandBookResponse): BookDocument[] {
  return (brandBook.assembled?.documents ?? brandBook.documents) as BookDocument[];
}

// Only a ready document has chunks a run can read.
function readyDocuments(brandBook: BrandBookResponse) {
  return bookDocuments(brandBook)
    .filter((doc) => doc.status === 'ready')
    .map(({ id, name }) => ({ id, name }));
}

export function BrandSourcesPanel({ brandBook }: { brandBook: BrandBookResponse }) {
  return (
    <SourcesTab
      documents={bookDocuments(brandBook)}
      onboarding={brandBook.assembled?.onboarding ?? null}
    />
  );
}
