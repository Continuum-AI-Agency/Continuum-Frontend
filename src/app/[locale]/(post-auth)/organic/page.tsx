import type { OrganicMetricPlatform } from '@continuum/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { ProductGate } from '@/components/billing/ProductGate';
import type { OrganicAgentMentionContext } from '@/components/organic/agent/OrganicAgentPanel';
import { OrganicAgentPanelLazy } from '@/components/organic/agent/OrganicAgentPanelLazy';
import { OrganicExploreLazy } from '@/components/organic/OrganicExploreLazy';
import { OrganicMetricsDashboardLazy } from '@/components/organic/OrganicMetricsDashboardLazy';
import { OrganicNoticeBridge } from '@/components/organic/OrganicNoticeBridge';
import { OrganicWorkspaceTabs } from '@/components/organic/OrganicWorkspaceTabs';
import { OrganicCalendarWorkspace } from '@/components/organic/primitives/OrganicCalendarWorkspace';
import { PlannerViewSkeleton } from '@/components/organic/primitives/PlannerViewSkeletons';
import type { OrganicTrendGroup, OrganicTrendType } from '@/components/organic/primitives/types';
import { ReviewQueueLazy } from '@/components/organic/review/ReviewQueueLazy';
import { CommentRulesWorkspaceLazy } from '@/components/organic/rules/CommentRulesWorkspaceLazy';
import {
  parseLayoutCookie,
  resolveStudioLayout,
  restrictLayout,
  STUDIO_LAYOUT_COOKIE,
  type StudioLayout,
} from '@/components/organic/workspace/workspaceLayout';
import { StylesShelfLazy } from '@/components/styles/StylesShelfLazy';
import { Skeleton } from '@/components/ui/skeleton';
import { resolveInitialCanvasRoomId } from '@/lib/ai-studio/canvas-room.server.ts';
import { fetchBrandInsights } from '@/lib/api/brandInsights.server.ts';
import { decideProductGate } from '@/lib/billing/productAccess';
import { getActiveBrandContext } from '@/lib/brands/active-brand-context';
import { fetchBrandIntegrationSummary } from '@/lib/integrations/brandProfile';
import { legacyJainaHref } from '@/lib/jaina/legacyRedirect';
import { ensureOnboardingState } from '@/lib/onboarding/storage';
import { deriveMetricAccountsByPlatform } from '@/lib/organic/metricAccounts';
import {
  deriveOrganicPlatformAccounts,
  type OrganicAccountOption,
} from '@/lib/organic/platformAccountOptions';
import type { OrganicPlatformKey } from '@/lib/organic/platforms';
import { isPostPlatform, ORGANIC_POST_PLATFORM_KEYS } from '@/lib/organic/postPlatforms';
import type { Trend } from '@/lib/organic/trends';
import type { BrandInsightsQuestion } from '@/lib/schemas/brandInsights';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type OrganicPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

// The route-level fallback. It used to be one full-bleed grey block, which is what a view
// switch looked like whenever a lazy planner view suspended past its own boundary. Sharing
// the planner's shaped skeletons means this fallback is recognisable as the app loading —
// and the testid lets a bench assert it is never attached while merely switching views.
function OrganicContentSkeleton({ view }: { view: 'week' | 'month' | 'list' }) {
  return (
    <div data-testid="organic-content-skeleton" className="flex h-full w-full flex-col gap-3">
      <Skeleton className="h-8 w-48 rounded-md" />
      <div className="min-h-0 flex-1">
        <PlannerViewSkeleton view={view} />
      </div>
    </div>
  );
}

async function OrganicContent({
  initialSelectedDraftId,
  initialWeekStart,
  initialView,
  initialComposeTrendId,
  initialComposePlatform,
  initialAgentSessionId,
  studioLayout,
  requestedRoomId,
}: {
  studioLayout: StudioLayout;
  requestedRoomId: string | null;
  initialSelectedDraftId: string | null;
  initialWeekStart: string | null;
  initialView: 'week' | 'month' | 'list';
  initialComposeTrendId: string | null;
  initialComposePlatform: OrganicPlatformKey | null;
  initialAgentSessionId: string | null;
}) {
  const uiText = await getTranslations('organic');
  const { activeBrandId, brandSummaries, brandAccess } = await getActiveBrandContext();
  if (!activeBrandId) {
    redirect('/onboarding');
  }
  // The canvas pane is AI Studio's canvas, so it follows AI Studio's product access.
  const canvasAvailable = decideProductGate('ai-studio', brandAccess).kind === 'allow';
  const layout = canvasAvailable ? studioLayout : restrictLayout(studioLayout, ['chat', 'planner']);
  const brandName = brandSummaries?.find((b) => b.id === activeBrandId)?.name;

  // These reads depend only on activeBrandId, so run them together.
  const [
    onboardingResult,
    integrationSummaryResult,
    insightsResult,
    brandDocsResult,
    brandTimeZoneResult,
    canvasRoomResult,
  ] = await Promise.allSettled([
    ensureOnboardingState(activeBrandId),
    fetchBrandIntegrationSummary(activeBrandId),
    fetchBrandInsights(activeBrandId, { revalidateSeconds: 300 }),
    (async () => {
      const supabase = await createSupabaseServerClient();
      const { data } = await supabase
        .schema('brand_profiles')
        .from('brand_documents')
        .select('id, name, kind, text_excerpt')
        .eq('brand_id', activeBrandId)
        .eq('progress_step', 'ready')
        .order('created_at', { ascending: false });
      return (data ?? []) as Array<{
        id: string;
        name: string;
        kind: string | null;
        text_excerpt: string | null;
      }>;
    })(),
    (async () => {
      const supabase = await createSupabaseServerClient();
      const { data } = await supabase
        .schema('brand_profiles')
        .from('brand_profiles')
        .select('timezone')
        .eq('id', activeBrandId)
        .single();
      // 'UTC' is the column default, "never set": the planner then uses the browser's zone, as
      // the agents do, until Settings or the first chat gives the brand one. A chosen UTC is
      // stored as 'Etc/UTC'.
      return data?.timezone === 'UTC' ? undefined : data?.timezone;
    })(),
    // Only an open canvas pane needs a room before first paint (so realtime connects at
    // once, as in AI Studio); a requested room is proven to belong to this brand.
    layout.panes.includes('canvas')
      ? resolveInitialCanvasRoomId(activeBrandId, requestedRoomId ?? undefined)
      : Promise.resolve(null),
  ]);
  if (canvasRoomResult.status === 'rejected') {
    console.error('[OrganicPage] Failed to resolve the canvas room', canvasRoomResult.reason);
  }
  const initialRoomId = canvasRoomResult.status === 'fulfilled' ? canvasRoomResult.value : null;

  if (onboardingResult.status === 'rejected') {
    throw onboardingResult.reason;
  }
  const { brandId, state: onboarding } = onboardingResult.value;
  const brandProfileId = brandId;

  const integrationSummary =
    integrationSummaryResult.status === 'fulfilled' ? integrationSummaryResult.value : null;
  if (integrationSummaryResult.status === 'rejected') {
    console.error(
      '[OrganicPage] Failed to load integration account summary',
      integrationSummaryResult.reason,
    );
  }

  // Shared with the automation action pickers so the planner and an automation
  // can never disagree about which (platform, account) pairs are publishable.
  const platformAccounts = deriveOrganicPlatformAccounts({
    integrationSummary,
    connections: onboarding.connections,
    platforms: ORGANIC_POST_PLATFORM_KEYS,
  });

  const activePlatformKeys = platformAccounts
    .filter((account) => account.options.length > 0)
    .map((account) => account.platform);

  const platformAccountIds = platformAccounts.reduce<Record<string, string>>((acc, account) => {
    if (account.connected && account.accountId) {
      acc[account.platform] = account.accountId;
    }
    return acc;
  }, {});

  // Every account the brand could publish to, per platform, as the page resolved them. Handles,
  // avatars and reauth state come from the candidates endpoint (usePublishAccounts), which the
  // switcher, the cards and the workspace's default seeding all read.
  const platformAccountOptions = platformAccounts.reduce<Record<string, OrganicAccountOption[]>>(
    (acc, account) => {
      if (account.connected && account.options.length > 0) {
        acc[account.platform] = account.options;
      }
      return acc;
    },
    {},
  );
  const fallbackPlatforms =
    activePlatformKeys.length > 0 ? activePlatformKeys : [...ORGANIC_POST_PLATFORM_KEYS];

  let selectorTrends: Trend[] = [];
  let trendTypes: OrganicTrendType[] = [];
  let insightsError: string | null = null;
  const brandDocuments = brandDocsResult.status === 'fulfilled' ? brandDocsResult.value : [];
  let organicAgentMentionContext: OrganicAgentMentionContext | undefined;
  const insights = insightsResult.status === 'fulfilled' ? insightsResult.value : null;

  if (insightsResult.status === 'fulfilled' && insights) {
    const brandTrends = insights.data.trendsAndEvents.trends;
    const nicheMap = insights.data.questionsByNiche.questionsByNiche || {};
    const allQuestions = Object.entries(nicheMap).flatMap(([niche, data]) => {
      const nicheData = data as { questions: BrandInsightsQuestion[] };
      return nicheData.questions.map((q) => ({ ...q, niche }));
    });

    organicAgentMentionContext = {
      generationId: insights.data.generationId,
      weekStartDate: insights.data.weekStartDate,
      trends: brandTrends,
      events: insights.data.trendsAndEvents.events,
      questions: allQuestions,
      documents: brandDocuments,
    };

    selectorTrends = brandTrends.map((trend) => ({
      id: trend.id,
      title: trend.title,
      summary: trend.description ?? trend.relevanceToBrand ?? uiText('trendSummaryFallback'),
      momentum: trend.isSelected ? 'rising' : 'stable',
      platforms: fallbackPlatforms,
      tags: trend.source ? [trend.source] : [],
      meta: {
        kind: 'trend' as const,
        confidence: trend.confidence,
        source: trend.source,
        sourceUrl: trend.sourceUrl,
        relevanceToBrand: trend.relevanceToBrand,
        analysisTags: trend.analysisTags,
        signalWindowStart: trend.signalWindowStart,
        signalWindowEnd: trend.signalWindowEnd,
        sourceSignalCount: trend.sourceSignalCount,
        recommendedPlatforms: trend.recommendedPlatforms,
        platformRecommendations: trend.platformRecommendations,
      },
    }));

    const mappedQuestions = allQuestions.map((q) => {
      const platformKey = q.socialPlatform?.toLowerCase().includes('linkedin')
        ? 'linkedin'
        : 'instagram';
      return {
        id: q.id,
        title: q.question,
        summary: q.whyRelevant ?? q.contentTypeSuggestion ?? uiText('questionSummaryFallback'),
        momentum: 'stable' as const,
        platforms: [platformKey] as OrganicPlatformKey[],
        tags: ['question', q.niche],
        meta: {
          kind: 'question' as const,
          confidence: q.confidence,
          relevanceToBrand: q.whyRelevant,
          analysisTags: q.analysisTags,
          sourceSignalCount: q.sourceSignalCount,
          recommendedPlatforms: q.recommendedPlatforms,
          platformRecommendations: q.platformRecommendations,
          niche: q.niche,
          contentTypeSuggestion: q.contentTypeSuggestion,
          whyRelevant: q.whyRelevant,
        },
      };
    });

    // Combine trends and questions
    selectorTrends = [...selectorTrends, ...mappedQuestions];

    const momentumGroups = ['rising', 'stable', 'cooling'] as const;
    const trendGroups: OrganicTrendGroup[] = momentumGroups
      .map((momentum) => {
        const items = selectorTrends.filter(
          (t) => t.momentum === momentum && !t.tags.includes('question'),
        );
        return {
          id: momentum,
          title:
            momentum === 'rising'
              ? 'Rising Now'
              : momentum === 'stable'
                ? 'Stable Interest'
                : 'Cooling Down',
          trends: items,
        };
      })
      .filter((group) => group.trends.length > 0);

    const mappedEvents = insights.data.trendsAndEvents.events.map((e) => ({
      id: e.id,
      title: e.title,
      summary: e.description ?? e.opportunity ?? uiText('eventSummaryFallback'),
      momentum: 'rising' as const,
      platforms: fallbackPlatforms,
      tags: ['event', e.date ?? ''],
      meta: {
        kind: 'event' as const,
        confidence: e.confidence,
        source: e.source,
        sourceUrl: e.sourceUrl,
        relevanceToBrand: e.relevanceToBrand,
        analysisTags: e.analysisTags,
        signalWindowStart: e.signalWindowStart,
        signalWindowEnd: e.signalWindowEnd,
        sourceSignalCount: e.sourceSignalCount,
        recommendedPlatforms: e.recommendedPlatforms,
        platformRecommendations: e.platformRecommendations,
        opportunity: e.opportunity,
        eventDate: e.date,
      },
    }));

    selectorTrends = [...selectorTrends, ...mappedEvents];

    trendTypes = [
      ...(trendGroups.length > 0
        ? [
            {
              id: 'trends',
              label: uiText('market_trends_211c0a2'),
              groups: trendGroups,
            },
          ]
        : []),
      ...(mappedEvents.length > 0
        ? [
            {
              id: 'events',
              label: uiText('key_events_1be2ed7'),
              groups: [
                {
                  id: 'all-events',
                  title: uiText('upcoming_events_e938bbb'),
                  trends: mappedEvents,
                },
              ],
            },
          ]
        : []),
      ...(mappedQuestions.length > 0
        ? [
            {
              id: 'questions',
              label: uiText('audience_questions_00e9182'),
              groups: [
                {
                  id: 'all-questions',
                  title: uiText('questions_by_niche_e9265cb'),
                  trends: mappedQuestions,
                },
              ],
            },
          ]
        : []),
    ];
  } else if (insightsResult.status === 'rejected') {
    // The rejection's own message is a technical English string; the toast says it plainly.
    insightsError = uiText('brandInsightsLoadFailed');
  }

  // If insights failed (or had no data), still surface documents if available.
  if (!organicAgentMentionContext && brandDocuments.length > 0) {
    organicAgentMentionContext = {
      trends: [],
      events: [],
      questions: [],
      documents: brandDocuments,
    };
  } else if (organicAgentMentionContext && !organicAgentMentionContext.documents) {
    organicAgentMentionContext = { ...organicAgentMentionContext, documents: brandDocuments };
  }

  const metricAccountsByPlatform = deriveMetricAccountsByPlatform({
    integrationSummary,
    onboardingConnections: {
      instagram: onboarding.connections.instagram,
      facebook: onboarding.connections.facebook,
      tiktok: onboarding.connections.tiktok,
    },
    fallbackLabels: {
      instagram: uiText('metricAccountFallback', { platform: 'instagram' }),
      facebook: uiText('metricAccountFallback', { platform: 'facebook' }),
      tiktok: uiText('metricAccountFallback', { platform: 'tiktok' }),
      youtube: uiText('metricAccountFallback', { platform: 'youtube' }),
      linkedin: uiText('metricAccountFallback', { platform: 'linkedin' }),
      x: uiText('metricAccountFallback', { platform: 'x' }),
    },
  });
  const initialMetricsPlatform: OrganicMetricPlatform =
    metricAccountsByPlatform.instagram.length > 0
      ? 'instagram'
      : metricAccountsByPlatform.tiktok.length > 0
        ? 'tiktok'
        : metricAccountsByPlatform.youtube.length > 0
          ? 'youtube'
          : metricAccountsByPlatform.linkedin.length > 0
            ? 'linkedin'
            : metricAccountsByPlatform.x.length > 0
              ? 'x'
              : 'facebook';

  return (
    <>
      <OrganicNoticeBridge brandId={brandProfileId} insightsError={insightsError} />
      <OrganicWorkspaceTabs
        brandId={brandProfileId}
        initialStudioLayout={layout}
        initialRoomId={initialRoomId}
        canvasAvailable={canvasAvailable}
        rulesSlot={
          <CommentRulesWorkspaceLazy
            brandId={brandProfileId}
            instagramAccountId={metricAccountsByPlatform.instagram[0]?.integrationAccountId ?? null}
          />
        }
        plannerSlot={
          <OrganicCalendarWorkspace
            trendTypes={trendTypes}
            trends={selectorTrends}
            // The planner adds Instagram as its usable empty-state row. Passing
            // every MVP platform here would falsely present disconnected
            // LinkedIn as active; trend suggestions can still use the broader
            // fallback platform set above.
            activePlatforms={activePlatformKeys}
            platformAccountIds={platformAccountIds}
            platformAccountOptions={platformAccountOptions}
            maxTrendSelections={5}
            brandProfileId={brandProfileId}
            brandName={brandName}
            brandTimeZone={
              brandTimeZoneResult.status === 'fulfilled' ? brandTimeZoneResult.value : undefined
            }
            initialSelectedDraftId={initialSelectedDraftId}
            initialWeekStart={initialWeekStart}
            initialView={initialView}
            initialComposeTrendId={initialComposeTrendId}
            initialComposePlatform={initialComposePlatform}
            postedContentAccountsByPlatform={metricAccountsByPlatform}
            insightsError={insightsError}
            trendsReportMissing={insightsResult.status === 'fulfilled' && insights === null}
          />
        }
        metricsSlot={
          <OrganicMetricsDashboardLazy
            brandId={brandProfileId}
            accountsByPlatform={metricAccountsByPlatform}
            initialPlatform={initialMetricsPlatform}
            brandInsights={
              insights
                ? {
                    trendsAndEvents: insights.data.trendsAndEvents,
                    questionsByNiche: insights.data.questionsByNiche,
                    generatedAt: insights.data.trendsAndEvents.generatedAt ?? insights.generatedAt,
                    status: insights.data.trendsAndEvents.status ?? insights.status,
                    weekStartDate: insights.data.weekStartDate,
                    weeks: insights.data.weeks,
                    generationKind: insights.data.generationKind,
                    generationCount: insights.data.generationCount,
                  }
                : {
                    trendsAndEvents: {
                      trends: [],
                      events: [],
                    },
                    questionsByNiche: { questionsByNiche: {} },
                  }
            }
          />
        }
        metricsPrefetchParams={{
          brandId: brandProfileId,
          integrationAccountId:
            metricAccountsByPlatform[initialMetricsPlatform][0]?.integrationAccountId ?? '',
          platform: initialMetricsPlatform,
        }}
        agentSlot={
          <OrganicAgentPanelLazy
            brandId={brandProfileId}
            platformAccountIds={platformAccountIds}
            mentionContext={organicAgentMentionContext}
            initialSessionId={initialAgentSessionId}
          />
        }
        exploreSlot={<OrganicExploreLazy brandId={brandProfileId} />}
        reviewSlot={<ReviewQueueLazy brandId={brandProfileId} />}
        stylesSlot={<StylesShelfLazy brandId={brandProfileId} />}
      />
    </>
  );
}

const VALID_VIEWS = ['week', 'month', 'list'] as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function OrganicPage({ searchParams }: OrganicPageProps) {
  const resolvedSearchParams = (searchParams ? await searchParams : undefined) ?? {};
  // The Organic agent is Jaina now: its tab (`tab=agent`) opens her page, with the thread. Before
  // the gate, so a brand with only Performance Plus reaches Jaina instead of Billing.
  const jainaHref = legacyJainaHref('/organic', resolvedSearchParams);
  if (jainaHref) redirect(jainaHref);
  // Before the Suspense boundary, so a brand without Organic never sees the planner skeleton.
  const denied = await ProductGate('organic');
  if (denied) return denied;
  const initialSelectedDraftIdRaw = resolvedSearchParams.draftId;
  const initialWeekStartRaw = resolvedSearchParams.weekStartId ?? resolvedSearchParams.weekStart;
  const initialViewRaw = resolvedSearchParams.view;
  const composeTrendIdRaw = resolvedSearchParams.composeTrendId;
  const composePlatformRaw = resolvedSearchParams.composePlatform;
  const initialSelectedDraftId =
    typeof initialSelectedDraftIdRaw === 'string' && initialSelectedDraftIdRaw.trim().length > 0
      ? initialSelectedDraftIdRaw
      : null;
  const initialWeekStart =
    typeof initialWeekStartRaw === 'string' && initialWeekStartRaw.trim().length > 0
      ? initialWeekStartRaw
      : null;
  const initialView: 'week' | 'month' | 'list' =
    typeof initialViewRaw === 'string' &&
    (VALID_VIEWS as readonly string[]).includes(initialViewRaw)
      ? (initialViewRaw as 'week' | 'month' | 'list')
      : 'month';
  // Dashboard "Generate from this trend" deep link — only real (uuid) trend ids
  // can anchor a one-shot generation, so anything else is dropped here.
  const initialComposeTrendId =
    typeof composeTrendIdRaw === 'string' && UUID_RE.test(composeTrendIdRaw)
      ? composeTrendIdRaw
      : null;
  const initialComposePlatform =
    typeof composePlatformRaw === 'string' && isPostPlatform(composePlatformRaw)
      ? composePlatformRaw
      : null;
  // The studio chat pane's thread (`/organic?sessionId=`); `tab=agent` links went to /jaina above.
  const agentSessionIdRaw = resolvedSearchParams.sessionId;
  const initialAgentSessionId =
    typeof agentSessionIdRaw === 'string' && agentSessionIdRaw.trim().length > 0
      ? agentSessionIdRaw
      : null;
  // Studio panes: the URL (including the old tab=planner|agent links) over the layout the
  // person left open last time, which is a cookie so this first paint already shows it.
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(resolvedSearchParams)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === 'string') urlParams.set(key, first);
  }
  const cookieStore = await cookies();
  const studioLayout = resolveStudioLayout(
    urlParams,
    parseLayoutCookie(cookieStore.get(STUDIO_LAYOUT_COOKIE)?.value),
  );
  const roomIdRaw = resolvedSearchParams.roomId;
  const requestedRoomId =
    typeof roomIdRaw === 'string' && UUID_RE.test(roomIdRaw) ? roomIdRaw : null;

  return (
    <div className="h-[var(--app-content-h)] min-h-[var(--workspace-min-height)] w-full min-w-0 overflow-hidden">
      <Suspense fallback={<OrganicContentSkeleton view={initialView} />}>
        <OrganicContent
          initialSelectedDraftId={initialSelectedDraftId}
          initialWeekStart={initialWeekStart}
          initialView={initialView}
          initialComposeTrendId={initialComposeTrendId}
          initialComposePlatform={initialComposePlatform}
          initialAgentSessionId={initialAgentSessionId}
          studioLayout={studioLayout}
          requestedRoomId={requestedRoomId}
        />
      </Suspense>
    </div>
  );
}
