'use client';

import {
  buildImplementProposalTurn,
  type JainaApprovalVariant,
  type LiveChangePreviewPayload,
} from '@continuum/contracts';
import { ReactFlowProvider } from '@xyflow/react';
import { AnimatePresence, motion } from 'motion/react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { CampaignCreativeActionsProvider } from '@/CampaignCanvas/components/CampaignCreativeActions';
import { useDeployRequest } from '@/CampaignCanvas/hooks/useDeployRequest';
import { useCampaignStore } from '@/CampaignCanvas/stores/useCampaignStore';
import {
  Bot,
  FileText,
  Gauge,
  Maximize2,
  Megaphone,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  Target,
} from '@/components/icons';
import { type AdAccount, AdAccountSelector } from '@/components/paid-media/AdAccountSelector';
import { CampaignsTabSkeleton } from '@/components/paid-media/campaigns/CampaignsTabSkeleton';
import { usePrefetchScaleCampaigns } from '@/components/paid-media/campaigns/usePrefetchScaleCampaigns';
import { SavedDashboardsPanel } from '@/components/paid-media/jaina/components/SavedDashboardsPanel';
import {
  AD_PLATFORMS,
  connectedPlatforms,
} from '@/components/paid-media/optimizer/sections/platforms/platformTabsModel';
import {
  useOptimizerAdAccounts,
  useOptimizerPortfolios,
  usePrefetchOptimizerOverview,
} from '@/components/paid-media/optimizer/useOptimizerData';
import { useOptimizerUrlState } from '@/components/paid-media/optimizer/useOptimizerUrlState';
import { PaidSetupDiagnostics } from '@/components/paid-media/PaidSetupDiagnostics';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSession } from '@/hooks/useSession';
import type { AutomationDeploymentEnvironment } from '@/lib/automations/access';
import { isAdminUser } from '@/lib/brands/brand-switcher-utils';
import { type CanvasViewContext, canvasViewContextOf } from '@/lib/campaign-canvas/canvasView';
import {
  buildCampaignCreativeRequest,
  type CampaignCreativeRequest,
} from '@/lib/campaign-canvas/creativeGeneration';
import type { LiveChangeDecision } from '@/lib/campaign-canvas/liveChange';
import { buildCampaignCanvasPayload } from '@/lib/campaign-canvas/payload';
import type { PortfolioViewModel } from '@/lib/campaign-canvas/portfolio';
import type { ScaffoldStructureDiff } from '@/lib/campaign-canvas/scaffoldDiff';
import type { VersionLine } from '@/lib/campaign-canvas/versions';
import { canAccessGoals } from '@/lib/goals/access';
import { JainaBrandScopeProvider } from '@/lib/jaina/brandScope';
import {
  jainaAdAccountParam,
  jainaNewConversationParam,
  jainaPlatformParam,
} from '@/lib/jaina/deepLink';
import type { PaidMediaPlatform } from '@/lib/paid-media/performance-types';
import { prefetchPaidMediaDashboard } from '@/lib/prefetch/paid-media-cache';
import { cn } from '@/lib/utils';
import {
  assignedAccountsForPlatform,
  chooseDefaultAdAccount,
  isSameAdAccount,
  openingPaidPlatform,
  rankPortfolioAccounts,
  readSavedAdAccount,
  saveAdAccount,
} from './adAccountSelection';
import { OptimizerSurfaceSkeleton } from './OptimizerSurfaceSkeleton';
import { ScaleHeaderBar } from './ScaleHeaderBar';

// `dashboard` is unfinished: no tab or sidebar entry leads to it, but a direct link still opens
// it. `creative-insights` is the view the bar's "Creative Insights" link opens; it replaced
// "What's working", whose `whats-working` links still land on it.
const PAID_MEDIA_TABS = [
  'dashboard',
  'performance',
  'campaigns',
  'conversions',
  'jaina',
  'creative-insights',
  'reports',
] as const;
type PaidMediaTab = (typeof PAID_MEDIA_TABS)[number];

function normalizePaidMediaTab(value: string | null): PaidMediaTab | null {
  if (value === 'budget') return 'performance';
  if (value === 'whats-working') return 'creative-insights';
  return PAID_MEDIA_TABS.some((tab) => tab === value) ? (value as PaidMediaTab) : null;
}

// The module tabs answer to the bar's width (`scale-bar`, see ScaleHeaderBar): narrow, each is
// its mark with the name kept for assistive tech, so the segmented control never clips; with
// room, the name replaces the mark. The marks match the sidebar's (Gauge, Bot). An inactive
// module reads in the muted ink: the primitive's text-foreground/65 measures 4.4:1 on the bar's
// muted fill, the ink 5.6:1 (PP-L1V-muted-caption-contrast-4.41).
// `min-h-[24px]` in px, not `min-h-6`: the root font size steps down to 13px on narrow screens, so
// rem-sized triggers measured 22px — under the 24px target floor.
const SCALE_TAB_CLASS = 'min-h-[24px] px-1.5 text-xs text-muted-foreground @[26rem]/scale-bar:px-3';
const SCALE_TAB_ICON_CLASS = 'size-3.5 @[26rem]/scale-bar:hidden';
const SCALE_TAB_LABEL_CLASS = 'sr-only @[26rem]/scale-bar:not-sr-only';

const OpenAiCampaignBar = dynamic(
  () =>
    import('@/CampaignCanvas/components/OpenAiCampaignBar').then((mod) => mod.OpenAiCampaignBar),
  { ssr: false },
);

const CampaignCanvas = dynamic(
  () => import('@/CampaignCanvas/components/CampaignCanvas').then((mod) => mod.CampaignCanvas),
  { ssr: false },
);

function DashboardSkeleton() {
  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-2 p-2">
      <div className="flex items-center justify-end gap-2">
        <Skeleton className="h-8 w-28 rounded-md" />
        <Skeleton className="h-8 w-32 rounded-md" />
        <Skeleton className="h-8 w-20 rounded-md" />
      </div>
      <div className="@container/paid-skeleton min-h-0">
        <div className="grid h-full min-h-0 gap-2 @[60rem]/paid-skeleton:grid-cols-[minmax(0,1fr)_clamp(16rem,22cqi,22rem)]">
          <Skeleton className="min-h-0 rounded-xl" />
          <Skeleton className="min-h-0 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

function JainaSkeleton() {
  return (
    <div className="flex flex-col h-full">
      <Skeleton className="flex-1 m-4 rounded-xl" />
      <Skeleton className="h-12 m-4 rounded-lg" />
    </div>
  );
}

const PaidMediaDashboard = dynamic(
  () =>
    import('@/components/paid-media/dashboard/PaidMediaDashboard').then(
      (mod) => mod.PaidMediaDashboard,
    ),
  { ssr: false, loading: () => <DashboardSkeleton /> },
);

const JainaChatSurface = dynamic(
  () =>
    import('@/components/paid-media/jaina/JainaChatSurface').then((mod) => mod.JainaChatSurface),
  { ssr: false, loading: () => <JainaSkeleton /> },
);

// The chat's companion canvas. Dynamic like the chat: the canvas store carries React Flow, and
// the Scale page's first load must not.
const ScaleCompanionCanvas = dynamic(
  () => import('@/CampaignCanvas/ScaleCompanionCanvas').then((mod) => mod.ScaleCompanionCanvas),
  { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> },
);
// The same pane, when the thread's newest proposal is an edit to a LIVE campaign: read-only.
const LiveChangeCompanion = dynamic(
  () => import('@/CampaignCanvas/LiveChangeCompanion').then((mod) => mod.LiveChangeCompanion),
  { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> },
);
// The same pane when one turn changes several campaigns: the portfolio band first.
const PortfolioCompanion = dynamic(
  () =>
    import('@/CampaignCanvas/portfolio/PortfolioCompanion').then((mod) => mod.PortfolioCompanion),
  { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> },
);

// Creative Insights: the account's angles, the next angle per ad set, and the kill / scale /
// iterate calls, with the win-rate explorer as a pop-out in its header.
const CreativeInsightsPage = dynamic(
  () =>
    import('@/components/paid-media/creative-insights/CreativeInsightsPage').then(
      (mod) => mod.CreativeInsightsPage,
    ),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full rounded-lg" /> },
);

// The "performance" tab slot now hosts the Paid Media Optimizer surface. The
// legacy CampaignPerformanceTab component is preserved on disk (see risks note
// for where it should be re-surfaced) but is no longer wired into this slot.
const OptimizerTab = dynamic(
  () =>
    import('@/components/paid-media/optimizer/NamedOptimizerTab').then(
      (mod) => mod.NamedOptimizerTab,
    ),
  { ssr: false, loading: () => <OptimizerSurfaceSkeleton /> },
);

// Meta only: every campaign on the account, active and paused, with Pause / Unpause through a
// Jaina approval.
const CampaignsTab = dynamic(
  () => import('@/components/paid-media/campaigns/CampaignsTab').then((mod) => mod.CampaignsTab),
  { ssr: false, loading: () => <CampaignsTabSkeleton /> },
);

// The weekly client report: results vs targets and the month-end forecast, drafted every Monday,
// reviewed by staff before anything reaches the client. Per brand, every platform.
const ClientReportsTab = dynamic(
  () =>
    import('@/components/paid-media/reports/ClientReportsTab').then((mod) => mod.ClientReportsTab),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full rounded-lg" /> },
);

// Meta only: the brand's Conversions API — pixel, one-off and CSV sends, webhook sources from the
// client's own tools, and the delivery log. Per brand, not per portfolio, so it is its own tab
// rather than an Optimizer sub-view (the Optimizer shows onboarding until a portfolio exists).
const ConversionsApiSection = dynamic(
  () =>
    import('@/components/paid-media/conversions/ConversionsApiSection').then(
      (mod) => mod.ConversionsApiSection,
    ),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full rounded-lg" /> },
);

type PaidMediaClientPageProps = {
  brandProfileId: string;
  brandName: string;
  brandLogoUrl?: string | null;
  initialAccounts?: AdAccount[];
  initialAdAccountId?: string | null;
  deploymentEnvironment?: AutomationDeploymentEnvironment;
};

type PaidMediaAccountContext = {
  brandProfileId: string;
  selectedAdAccount: string | null;
  /** The person picked this account in this brand context; defaults stop overriding it. */
  userChosen: boolean;
};

type SavedAccountChoice = { key: string; accountId: string | null };

export default function PaidMediaClientPage({
  brandProfileId,
  brandName,
  brandLogoUrl = null,
  initialAccounts,
  initialAdAccountId,
  deploymentEnvironment = 'production',
}: PaidMediaClientPageProps) {
  const uiText = useTranslations('scale');
  const searchParams = useSearchParams();
  const router = useRouter();
  const tabParam = searchParams.get('tab');
  const normalizedTabParam = normalizePaidMediaTab(tabParam);
  // Deep link from completion toasts (/scale?tab=jaina&sessionId=...): a session id
  // implies the Jaina tab even when the tab param is missing or invalid.
  const jainaSessionIdParam = searchParams.get('sessionId');
  // The ad account the linked conversation belongs to (`jainaSessionHref`). Jaina reads history
  // for the selected account, so a link that did not pin it opened the default account's Jaina.
  const deepLinkAdAccountId = jainaAdAccountParam(searchParams.get('adAccountId'));
  // Deep link with a question already written (/scale?tab=jaina&prompt=...): the Optimizer's
  // "Ask Jaina" chips, "Explore options with Jaina" and a dashboard's refresh all land here.
  // A slash-prefixed prompt is a Goal command, not chat input, and is left alone.
  const jainaPromptParam = searchParams.get('prompt');
  const jainaInitialPrompt =
    jainaPromptParam && jainaPromptParam.trim().length > 0 && !jainaPromptParam.startsWith('/')
      ? jainaPromptParam
      : null;
  // The platform a question was asked from (the Optimizer's Google or TikTok tab): the turn is
  // scoped to the brand's account there.
  const jainaPlatform = jainaPlatformParam(searchParams.get('platform'));
  // An Ask-Jaina chip's question is a fresh ask (`new=1`): it opens its own conversation.
  const jainaNewConversation = jainaNewConversationParam(searchParams.get('new'));
  const clearJainaPrompt = React.useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (!params.has('prompt')) return;
    params.delete('prompt');
    params.delete('new');
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [router, searchParams]);
  const { user } = useSession();
  const goalsAccessEnabled = canAccessGoals({
    isAdmin: isAdminUser(user),
    environment: deploymentEnvironment,
  });
  const [, startTabTransition] = React.useTransition();

  const [accountContext, setAccountContext] = React.useState<PaidMediaAccountContext>(() => ({
    brandProfileId,
    selectedAdAccount: initialAdAccountId ?? null,
    userChosen: false,
  }));
  const isBrandContextTransition = accountContext.brandProfileId !== brandProfileId;
  const selectedAdAccount = isBrandContextTransition ? null : accountContext.selectedAdAccount;
  const setSelectedAdAccount = React.useCallback(
    (adAccountId: string | null, userChosen = false) => {
      setAccountContext((current) => {
        if (current.brandProfileId !== brandProfileId) return current;
        if (current.selectedAdAccount === adAccountId && current.userChosen === userChosen) {
          return current;
        }
        return { ...current, selectedAdAccount: adAccountId, userChosen };
      });
    },
    [brandProfileId],
  );
  const [platform, setPlatform] = React.useState<PaidMediaPlatform>('meta');
  // A person's pick is remembered per brand and platform; an auto-selection never is.
  const handleUserSelectAdAccount = React.useCallback(
    (adAccountId: string) => {
      setSelectedAdAccount(adAccountId, true);
      saveAdAccount(brandProfileId, platform, adAccountId);
    },
    [brandProfileId, platform, setSelectedAdAccount],
  );
  const handleAutoSelectAdAccount = React.useCallback(
    (adAccountId: string) => setSelectedAdAccount(adAccountId),
    [setSelectedAdAccount],
  );
  const [selectedCampaign, setSelectedCampaign] = React.useState<string | null>(null);
  const prefetchOptimizerOverview = usePrefetchOptimizerOverview(brandProfileId, selectedAdAccount);
  const prefetchScaleCampaigns = usePrefetchScaleCampaigns(brandProfileId, selectedAdAccount);

  // The optimizer admits only ad accounts ASSIGNED to this brand
  // (plugin_mcp.list_brand_ad_accounts). Scope the picker to that exact set so it
  // can never offer an account the optimizer rejects with "isn't linked to this
  // brand". That RPC covers meta + google only — LinkedIn stays unfiltered. While
  // the query loads or errors we pass undefined so the selector shows everything
  // (an outage must never dead-end the picker).
  const optimizerAccounts = useOptimizerAdAccounts(brandProfileId);
  const assignedAccountIds = React.useMemo(() => {
    if (platform !== 'meta' && platform !== 'google-ads') return undefined;
    if (!optimizerAccounts.isSuccess) return undefined;
    return optimizerAccounts.data.map((account) => account.account_id);
  }, [platform, optimizerAccounts.isSuccess, optimizerAccounts.data]);
  // The same assigned rows carry names, so the picker can render them without waiting on
  // the integration summary — the request that held "Loading accounts..." on beta.
  const knownAccounts = React.useMemo(() => {
    if (!optimizerAccounts.isSuccess) return undefined;
    return assignedAccountsForPlatform(optimizerAccounts.data, platform);
  }, [platform, optimizerAccounts.isSuccess, optimizerAccounts.data]);
  // The platforms that feed the module, as the account chip's stacked marks.
  const accountChip = React.useMemo(() => {
    const connected = optimizerAccounts.isSuccess
      ? connectedPlatforms(optimizerAccounts.data)
      : null;
    return {
      brandName,
      brandLogoUrl,
      platforms: connected ? AD_PLATFORMS.filter((candidate) => connected[candidate]) : [],
    };
  }, [brandName, brandLogoUrl, optimizerAccounts.isSuccess, optimizerAccounts.data]);

  // Read after mount: storage is per-viewer and the server render cannot see it. The key
  // pins the read to its brand and platform so a stale read never applies to the next one.
  const savedChoiceKey = `${brandProfileId}:${platform}`;
  const [savedChoice, setSavedChoice] = React.useState<SavedAccountChoice | null>(null);
  React.useEffect(() => {
    setSavedChoice({
      key: savedChoiceKey,
      accountId: readSavedAdAccount(brandProfileId, platform),
    });
  }, [savedChoiceKey, brandProfileId, platform]);
  const savedAccountId = savedChoice?.key === savedChoiceKey ? savedChoice.accountId : null;
  const savedChoiceRead = savedChoice?.key === savedChoiceKey;

  const brandPortfolios = useOptimizerPortfolios(brandProfileId, null);
  const portfoliosSettled = brandPortfolios.isSuccess || brandPortfolios.isError;
  const portfolioAccountRank = React.useMemo(
    () => rankPortfolioAccounts(brandPortfolios.brandPortfolios),
    [brandPortfolios.brandPortfolios],
  );
  const preferredAccountId = React.useMemo(
    () =>
      knownAccounts
        ? chooseDefaultAdAccount({
            candidates: knownAccounts,
            savedAccountId,
            portfolioAccountRank,
          })
        : null,
    [knownAccounts, savedAccountId, portfolioAccountRank],
  );

  // A deep link's account is applied once per link, as a pick, so the default below does not
  // move off it; a later pick by the person is theirs to keep.
  const deepLinkedAccountId = React.useMemo(
    () =>
      deepLinkAdAccountId
        ? (knownAccounts?.find((account) => isSameAdAccount(account.id, deepLinkAdAccountId))?.id ??
          null)
        : null,
    [deepLinkAdAccountId, knownAccounts],
  );
  const [appliedDeepLinkAccountId, setAppliedDeepLinkAccountId] = React.useState<string | null>(
    null,
  );
  React.useEffect(() => {
    if (!deepLinkedAccountId || isBrandContextTransition) return;
    if (appliedDeepLinkAccountId === deepLinkedAccountId) return;
    setAppliedDeepLinkAccountId(deepLinkedAccountId);
    setSelectedAdAccount(deepLinkedAccountId, true);
  }, [
    appliedDeepLinkAccountId,
    deepLinkedAccountId,
    isBrandContextTransition,
    setSelectedAdAccount,
  ]);
  // Jaina opens the linked conversation ONCE, on its first history load, for the account it is
  // handed. Handing it the default account while the link's account is still being resolved
  // would spend the link on the wrong account's history.
  const jainaAccountPending =
    deepLinkAdAccountId !== null &&
    (optimizerAccounts.isPending ||
      (deepLinkedAccountId !== null && appliedDeepLinkAccountId !== deepLinkedAccountId));

  // Until the person picks, the page sits on the preferred account rather than the server
  // seed (the alphabetical first assigned account). A saved choice applies at once; the
  // portfolio-holder default waits for the portfolio list so it does not flip twice.
  React.useEffect(() => {
    if (isBrandContextTransition || accountContext.userChosen) return;
    // The deep link's pick lands in the same flush; the default must not overwrite it.
    if (deepLinkedAccountId) return;
    if (!preferredAccountId || !savedChoiceRead) return;
    if (!savedAccountId && !portfoliosSettled) return;
    if (isSameAdAccount(selectedAdAccount, preferredAccountId)) return;
    setSelectedAdAccount(preferredAccountId);
  }, [
    isBrandContextTransition,
    accountContext.userChosen,
    deepLinkedAccountId,
    preferredAccountId,
    savedChoiceRead,
    savedAccountId,
    portfoliosSettled,
    selectedAdAccount,
    setSelectedAdAccount,
  ]);

  // Switching ad platform clears the account so the selector auto-picks one for it.
  const platformPickedByHand = React.useRef(false);
  const handlePlatformChange = React.useCallback(
    (next: PaidMediaPlatform) => {
      platformPickedByHand.current = true;
      setPlatform(next);
      setSelectedAdAccount(null);
    },
    [setSelectedAdAccount],
  );
  const [activeTab, setActiveTab] = React.useState<PaidMediaTab>(
    normalizedTabParam ?? (jainaSessionIdParam || jainaInitialPrompt ? 'jaina' : 'performance'),
  );
  const [creativeRequest, setCreativeRequest] = React.useState<CampaignCreativeRequest | null>(
    null,
  );
  const [isCanvasOpen, setIsCanvasOpen] = React.useState(false);
  // The scaffold the Jaina thread is about, shown on its companion canvas.
  const [companionScaffoldId, setCompanionScaffoldId] = React.useState<string | null>(null);
  // Why the companion shows its scaffold: a proposal opens in Read, anything else in Map.
  const [companionViewContext, setCompanionViewContext] =
    React.useState<CanvasViewContext>('manual');
  const [companionViewTask, setCompanionViewTask] = React.useState(0);
  // The Backend's diff of a campaign copy, so the companion marks exactly what it adds.
  const [companionStructureDiff, setCompanionStructureDiff] =
    React.useState<ScaffoldStructureDiff | null>(null);
  // A pending edit to a live campaign, shown on the same pane until a scaffold takes it over.
  const [companionLiveChange, setCompanionLiveChange] = React.useState<{
    preview: LiveChangePreviewPayload;
    decision: LiveChangeDecision;
    versions: VersionLine | null;
    onDecide: ((decision: 'approve' | 'deny', variant?: JainaApprovalVariant) => void) | null;
    pendingDecision: 'approve' | 'deny' | null;
    variants: ReadonlyArray<{ variant: JainaApprovalVariant; label: string }> | null;
  } | null>(null);
  // The scaffold's versions the thread drew, for the companion's version line.
  const [companionScaffoldVersions, setCompanionScaffoldVersions] =
    React.useState<VersionLine | null>(null);
  // A turn that changes several campaigns: the companion shows its portfolio until another
  // proposal takes the pane over.
  const [companionPortfolio, setCompanionPortfolio] = React.useState<{
    messageId: string;
    portfolio: PortfolioViewModel;
    versionsByRow: Record<string, VersionLine>;
  } | null>(null);
  // A turn the companion canvas hands the chat ("Generate with Jaina"), and its Deploy paused.
  const [companionTurn, setCompanionTurn] = React.useState<{ id: string; text: string } | null>(
    null,
  );
  const companionDeploy = useDeployRequest();
  const canvasNodes = useCampaignStore((store) => store.nodes);
  const canvasEdges = useCampaignStore((store) => store.edges);
  const canvasPlatform = useCampaignStore((store) => store.platform);
  const campaignCanvasPayload = React.useMemo(() => {
    if (!isCanvasOpen || canvasPlatform !== 'meta') return null;
    try {
      return buildCampaignCanvasPayload(canvasNodes, canvasEdges, {
        source: 'propose',
        brandProfileId,
        adAccountId: selectedAdAccount,
      });
    } catch {
      // Match the full Canvas page: an invalid graph still permits ordinary chat.
      return null;
    }
  }, [isCanvasOpen, canvasPlatform, canvasNodes, canvasEdges, brandProfileId, selectedAdAccount]);
  const handleGenerateCreative = React.useCallback(
    async (nodeId: string) => {
      if (!brandProfileId || !selectedAdAccount)
        throw new Error('Select a brand and ad account first.');
      const request = await buildCampaignCreativeRequest({
        ...useCampaignStore.getState(),
        nodeId,
        brandId: brandProfileId,
        adAccountId: selectedAdAccount,
      });
      setCreativeRequest(request);
      setActiveTab('jaina');
      setIsCanvasOpen(true);
    },
    [brandProfileId, selectedAdAccount],
  );
  // The ads-manager panel on the Dashboard tab. Separate from `isCanvasOpen`, which is
  // Jaina's canvas: the two tabs open the same canvas for different reasons and closing
  // one must not close the other.
  const [isAdsManagerOpen, setIsAdsManagerOpen] = React.useState(false);
  const adsManagerShellRef = React.useRef<HTMLDivElement | null>(null);
  const [isJainaFullscreen, setIsJainaFullscreen] = React.useState(false);
  const [canvasWidthPx, setCanvasWidthPx] = React.useState(540);
  const [isResizingCanvas, setIsResizingCanvas] = React.useState(false);
  const canvasShellRef = React.useRef<HTMLDivElement | null>(null);

  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(true);
  }, []);

  // Reset brand-dependent state when server re-renders with a new brand
  // biome-ignore lint/correctness/useExhaustiveDependencies: brandProfileId is the intended trigger — this reset must re-run when the active brand changes, not only when initialAdAccountId does.
  React.useEffect(() => {
    setAccountContext((current) => {
      const nextAdAccount = initialAdAccountId ?? null;
      if (current.brandProfileId === brandProfileId) return current;
      return {
        brandProfileId,
        selectedAdAccount: nextAdAccount,
        userChosen: false,
      };
    });
    setSelectedCampaign(null);
    setPlatform('meta');
    platformPickedByHand.current = false;
  }, [brandProfileId, initialAdAccountId]);

  // Until the person picks a platform, Scale opens on the one the brand has an ad account on: a
  // brand whose only accounts are Google's used to land on "Connect an ad account". Declared after
  // the brand reset above, so on mount and on a brand switch it has the last word.
  React.useEffect(() => {
    if (platformPickedByHand.current || !optimizerAccounts.isSuccess) return;
    const opening = openingPaidPlatform(optimizerAccounts.data);
    if (opening !== platform) setPlatform(opening);
  }, [optimizerAccounts.isSuccess, optimizerAccounts.data, platform]);

  React.useEffect(() => {
    if (normalizedTabParam) {
      setActiveTab((current) => (current === normalizedTabParam ? current : normalizedTabParam));
    }
  }, [normalizedTabParam]);

  const handleTabChange = (value: string) => {
    const normalizedTab = normalizePaidMediaTab(value);
    if (!normalizedTab) return;
    setActiveTab(normalizedTab);
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', normalizedTab);
    startTabTransition(() => {
      router.replace(`?${params.toString()}`, { scroll: false });
    });
  };

  // A cited optimizer figure in a Jaina answer opens the read it was taken from. Two pieces of
  // state have to move together for that to land anywhere: the paid-media tab, which is React
  // state on this shell, and where inside the optimizer to arrive, which is URL state the
  // optimizer already owns. Stable identity matters — `JainaMessageItem` is memoized, and a new
  // function each render would put every finished message back into each streaming frame.
  const { openAccountRead } = useOptimizerUrlState();
  const handleOpenAccountRead = React.useCallback(() => {
    setActiveTab('performance');
    openAccountRead();
  }, [openAccountRead]);

  // Prefetch dashboard data while user is on Jaina tab so data is warm on switch-back
  React.useEffect(() => {
    if (activeTab !== 'jaina' || !selectedAdAccount) return;
    const idleHandle =
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback(() =>
            prefetchPaidMediaDashboard({ brandId: brandProfileId, adAccountId: selectedAdAccount }),
          )
        : setTimeout(
            () =>
              prefetchPaidMediaDashboard({
                brandId: brandProfileId,
                adAccountId: selectedAdAccount,
              }),
            2000,
          );
    return () => {
      if (typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(idleHandle as number);
      } else {
        clearTimeout(idleHandle as ReturnType<typeof setTimeout>);
      }
    };
  }, [activeTab, brandProfileId, selectedAdAccount]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: selectedAdAccount is the intended trigger — the selected campaign is cleared whenever the ad account changes.
  React.useEffect(() => {
    setSelectedCampaign(null);
  }, [selectedAdAccount]);

  const handleCreateNewCampaign = React.useCallback(async () => {
    // Imported here rather than at module scope so the canvas store (and React Flow with
    // it) stays out of the Dashboard bundle until someone actually opens the builder.
    const { useCampaignStore } = await import('@/CampaignCanvas/stores/useCampaignStore');
    useCampaignStore.getState().startOpenAiDraft();
    setIsAdsManagerOpen(true);
  }, []);

  const handleToggleCanvas = React.useCallback(() => {
    // Opened by hand: the person came to work on the graph, so it opens in Map.
    setCompanionViewContext('manual');
    setIsCanvasOpen((previous) => !previous);
  }, []);

  React.useEffect(() => {
    if (activeTab !== 'jaina') setIsJainaFullscreen(false);
  }, [activeTab]);

  const handleCanvasActionApplied = React.useCallback(() => {
    setIsCanvasOpen(true);
  }, []);

  // A proposal or a card's Expand opens the companion; a loaded thread only points it, so
  // switching threads never reopens a canvas someone closed.
  const handleScaffoldFocus = React.useCallback(
    (
      parentScaffoldId: string,
      reason: 'proposed' | 'thread' | 'expand',
      diff: ScaffoldStructureDiff | null,
      versions?: VersionLine | null,
    ) => {
      setCompanionScaffoldId(parentScaffoldId);
      setCompanionViewContext(canvasViewContextOf(reason));
      setCompanionStructureDiff(diff);
      setCompanionScaffoldVersions(versions ?? null);
      // Each focus is a task of its own: a second proposal re-opens in Read even mid-edit.
      setCompanionViewTask((task) => task + 1);
      if (reason !== 'thread') {
        setCompanionLiveChange(null);
        setCompanionPortfolio(null);
        setIsCanvasOpen(true);
      }
    },
    [],
  );
  const handleLiveChangeFocus = React.useCallback(
    (focus: {
      preview: LiveChangePreviewPayload;
      decision: LiveChangeDecision;
      opened: boolean;
      versions?: VersionLine | null;
      onDecide?: (decision: 'approve' | 'deny', variant?: JainaApprovalVariant) => void;
      pendingDecision?: 'approve' | 'deny' | null;
      variants?: ReadonlyArray<{ variant: JainaApprovalVariant; label: string }> | null;
    }) => {
      const next = {
        preview: focus.preview,
        decision: focus.decision,
        versions: focus.versions ?? null,
        onDecide: focus.onDecide ?? null,
        pendingDecision: focus.pendingDecision ?? null,
        variants: focus.variants ?? null,
      };
      if (focus.opened) {
        setCompanionLiveChange(next);
        setCompanionPortfolio(null);
        setIsCanvasOpen(true);
        return;
      }
      // A decision arriving later updates the preview already on screen; nothing else does.
      setCompanionLiveChange((current) =>
        current && current.preview.partId === focus.preview.partId ? next : current,
      );
    },
    [],
  );
  const handlePortfolioFocus = React.useCallback(
    (focus: {
      messageId: string;
      portfolio: PortfolioViewModel;
      versionsByRow: Record<string, VersionLine>;
      opened: boolean;
    }) => {
      const next = {
        messageId: focus.messageId,
        portfolio: focus.portfolio,
        versionsByRow: focus.versionsByRow,
      };
      if (focus.opened) {
        setCompanionPortfolio(next);
        setIsCanvasOpen(true);
        return;
      }
      // More of the same turn streamed in: the band on screen grows; nothing else does.
      setCompanionPortfolio((current) =>
        current && current.messageId === focus.messageId ? next : current,
      );
    },
    [],
  );
  // A run holds the Jaina conversation: the canvas button waits for it instead of sending into it.
  const [jainaRunInFlight, setJainaRunInFlight] = React.useState(false);
  const sendCompanionTurn = React.useCallback((text: string) => {
    setCompanionTurn({ id: crypto.randomUUID(), text });
  }, []);
  // The proposal on the canvas, as the turn that opens its approval cards; null offers no button.
  const implementTurn = React.useMemo(
    () => (companionLiveChange ? buildImplementProposalTurn(companionLiveChange.preview) : null),
    [companionLiveChange],
  );
  const clearCompanionTurn = React.useCallback(() => setCompanionTurn(null), []);

  const getCanvasWidthLimits = React.useCallback(() => {
    const shellWidth = canvasShellRef.current?.clientWidth ?? 1200;
    const min = Math.max(320, Math.floor(shellWidth * 0.25));
    const max = Math.max(min, Math.floor(shellWidth * 0.7));
    return { min, max };
  }, []);

  const clampCanvasWidth = React.useCallback(
    (value: number) => {
      const { min, max } = getCanvasWidthLimits();
      return Math.max(min, Math.min(max, value));
    },
    [getCanvasWidthLimits],
  );

  const handleCanvasResizeStart = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!isCanvasOpen) return;
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = canvasWidthPx;

      setIsResizingCanvas(true);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const deltaX = moveEvent.clientX - startX;
        const nextWidth = clampCanvasWidth(startWidth - deltaX);
        setCanvasWidthPx(nextWidth);
      };

      const handlePointerUp = () => {
        setIsResizingCanvas(false);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
    },
    [canvasWidthPx, clampCanvasWidth, isCanvasOpen],
  );

  React.useEffect(() => {
    const updateWidth = () => {
      setCanvasWidthPx((current) => clampCanvasWidth(current));
    };
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [clampCanvasWidth]);

  const hasSeededCanvasWidth = React.useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: activeTab is the intended trigger — the canvas shell re-mounts per tab, so the observer must re-attach and re-seed its width when the tab changes.
  React.useEffect(() => {
    const shell = canvasShellRef.current;
    if (!shell || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const parentWidth = entry.contentRect.width;
      if (parentWidth <= 0) return;
      if (!hasSeededCanvasWidth.current) {
        hasSeededCanvasWidth.current = true;
        const seeded = Math.min(Math.max(parentWidth * 0.4, 320), 560);
        setCanvasWidthPx(clampCanvasWidth(seeded));
      } else {
        setCanvasWidthPx((current) => clampCanvasWidth(current));
      }
    });
    observer.observe(shell);
    return () => observer.disconnect();
  }, [clampCanvasWidth, activeTab]);

  // When no ad account is selected the paid surfaces have nothing to render, so
  // we replace the empty dashboard/optimization panels with an actionable setup
  // path instead of blank charts (IMP-010 / BUG-003 / BUG-004). Jaina keeps its
  // own concierge inside JainaChatSurface.
  const renderBlockedState = () => (
    <div className="flex h-full min-h-0 items-center justify-center overflow-y-auto p-4">
      <PaidSetupDiagnostics
        brandId={brandProfileId}
        platform={platform}
        onPlatformChange={handlePlatformChange}
        heading={uiText('connect_an_ad_account_to_unlock_scale_5301263')}
        description={uiText('scale_reads_your_campaigns_to_show_pacing_dco_dd069ce')}
      />
    </div>
  );

  if (!mounted) {
    return (
      <div className="box-border grid h-full min-h-0 w-full max-w-none grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden px-[var(--app-shell-pad-inline)] py-2">
        <Skeleton className="h-8 w-[min(28rem,80%)] rounded-md" />
        <Skeleton className="h-full min-h-0 w-full rounded-lg" />
      </div>
    );
  }

  if (isBrandContextTransition) {
    return (
      <div
        role="status"
        aria-label={uiText('switching_scale_brand_context_0517a85')}
        className="box-border grid h-full min-h-0 w-full max-w-none grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden px-[var(--app-shell-pad-inline)] py-2"
      >
        <span className="sr-only">{uiText.rich('sentence_e1d9720a5de8', { v0: brandName })}</span>
        <Skeleton className="h-8 w-[min(28rem,80%)] rounded-md" />
        <Skeleton className="h-full min-h-0 w-full rounded-lg" />
      </div>
    );
  }

  const creativeInsightsAvailable = platform === 'meta' && Boolean(selectedAdAccount);

  return (
    <div className="@container/paid box-border h-full min-h-0 w-full max-w-none overflow-hidden">
      <Tabs
        value={activeTab}
        onValueChange={handleTabChange}
        className="flex h-full min-h-0 flex-col gap-0 overflow-hidden"
      >
        <ScaleHeaderBar>
          <div data-tour-id="paid-account-selector" className="inline-flex min-w-0">
            <AdAccountSelector
              brandId={brandProfileId}
              platform={activeTab === 'jaina' ? 'all' : platform}
              selectedAccountId={selectedAdAccount}
              onSelect={handleUserSelectAdAccount}
              onAutoSelect={handleAutoSelectAdAccount}
              initialTimelineAccounts={initialAccounts}
              assignedAccountIds={assignedAccountIds}
              knownAccounts={knownAccounts}
              preferredAccountId={preferredAccountId}
              chip={accountChip}
            />
          </div>
          <div className="ms-auto flex shrink-0 items-center gap-1 hit-area-row [--hit-area-gap:calc(var(--spacing)*1)] @[30rem]/scale-bar:gap-2 @[30rem]/scale-bar:[--hit-area-gap:calc(var(--spacing)*2)]">
            {/* The canvas sits BESIDE the chat and full screen only drops the app chrome; in a
             *  bar too narrow for the tabs' names neither has room to give, so both wait for
             *  a wider bar rather than push the tabs out of it. */}
            {activeTab === 'jaina' ? (
              <>
                <Button
                  type="button"
                  variant={isCanvasOpen ? 'outline' : 'ghost'}
                  size="sm"
                  onClick={handleToggleCanvas}
                  className="hidden h-7 gap-1.5 px-2 text-xs @[30rem]/scale-bar:inline-flex"
                  aria-pressed={isCanvasOpen}
                >
                  {isCanvasOpen ? (
                    <PanelRightClose className="size-3.5" />
                  ) : (
                    <PanelRightOpen className="size-3.5" />
                  )}
                  {isCanvasOpen ? uiText('hide_canvas_27109ec') : uiText('canvas_3824a9f')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsJainaFullscreen((v) => !v)}
                  className="hidden h-7 w-7 p-0 @[30rem]/scale-bar:inline-flex"
                  aria-label={
                    isJainaFullscreen
                      ? uiText('exit_full_screen_897e0cf')
                      : uiText('full_screen_674fe2a')
                  }
                  aria-pressed={isJainaFullscreen}
                >
                  {isJainaFullscreen ? (
                    <Minimize2 className="size-3.5" />
                  ) : (
                    <Maximize2 className="size-3.5" />
                  )}
                </Button>
              </>
            ) : null}
            {creativeInsightsAvailable ? (
              <button
                type="button"
                onClick={() => handleTabChange('creative-insights')}
                aria-current={activeTab === 'creative-insights' ? 'page' : undefined}
                data-testid="whats-working-link"
                className={cn(
                  'hit-area inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-xs font-semibold whitespace-nowrap text-primary-ink transition-colors',
                  'hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  activeTab === 'creative-insights' && 'bg-primary/10',
                )}
              >
                <Sparkles aria-hidden="true" className="size-3.5" />
                <span className="sr-only @[44rem]/scale-bar:not-sr-only">
                  {uiText('creative_insights_48bfa3e')}
                </span>
              </button>
            ) : null}
            <TabsList className="h-8 min-h-[30px] shrink-0">
              <TabsTrigger
                value="performance"
                className={SCALE_TAB_CLASS}
                onMouseEnter={() => {
                  void import('@/components/paid-media/optimizer/NamedOptimizerTab');
                  prefetchOptimizerOverview();
                }}
                onFocus={() => {
                  void import('@/components/paid-media/optimizer/NamedOptimizerTab');
                  prefetchOptimizerOverview();
                }}
              >
                <Gauge aria-hidden="true" className={SCALE_TAB_ICON_CLASS} />
                <span className={SCALE_TAB_LABEL_CLASS}>{uiText('optimizer_2ee6172')}</span>
              </TabsTrigger>
              {platform === 'meta' ? (
                <TabsTrigger
                  value="campaigns"
                  className={SCALE_TAB_CLASS}
                  onMouseEnter={() => {
                    void import('@/components/paid-media/campaigns/CampaignsTab');
                    prefetchScaleCampaigns();
                  }}
                  onFocus={() => {
                    void import('@/components/paid-media/campaigns/CampaignsTab');
                    prefetchScaleCampaigns();
                  }}
                >
                  <Megaphone aria-hidden="true" className={SCALE_TAB_ICON_CLASS} />
                  <span className={SCALE_TAB_LABEL_CLASS}>{uiText('campaigns_30e9a08')}</span>
                </TabsTrigger>
              ) : null}
              {platform === 'meta' ? (
                <TabsTrigger
                  value="conversions"
                  className={SCALE_TAB_CLASS}
                  onMouseEnter={() => {
                    void import('@/components/paid-media/conversions/ConversionsApiSection');
                  }}
                  onFocus={() => {
                    void import('@/components/paid-media/conversions/ConversionsApiSection');
                  }}
                >
                  <Target aria-hidden="true" className={SCALE_TAB_ICON_CLASS} />
                  <span className={SCALE_TAB_LABEL_CLASS}>{uiText('conversions_236c262')}</span>
                </TabsTrigger>
              ) : null}
              <TabsTrigger
                value="jaina"
                data-tour-id="paid-jaina-tab"
                className={SCALE_TAB_CLASS}
                onMouseEnter={() => {
                  void import('@/components/paid-media/jaina/JainaChatSurface');
                }}
                onFocus={() => {
                  void import('@/components/paid-media/jaina/JainaChatSurface');
                }}
              >
                <Bot aria-hidden="true" className={SCALE_TAB_ICON_CLASS} />
                <span className={SCALE_TAB_LABEL_CLASS}>{uiText('jaina_15cdaaf')}</span>
              </TabsTrigger>
              <TabsTrigger
                value="reports"
                className={SCALE_TAB_CLASS}
                onMouseEnter={() => {
                  void import('@/components/paid-media/reports/ClientReportsTab');
                }}
                onFocus={() => {
                  void import('@/components/paid-media/reports/ClientReportsTab');
                }}
              >
                <FileText aria-hidden="true" className={SCALE_TAB_ICON_CLASS} />
                <span className={SCALE_TAB_LABEL_CLASS}>{uiText('reports_88bc3fe')}</span>
              </TabsTrigger>
            </TabsList>
          </div>
        </ScaleHeaderBar>

        <TabsContent
          value="dashboard"
          className="box-border flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {/* A saved dashboard is something you READ, so it belongs with the numbers rather
           *  than inside the chat that happened to produce it. Jaina is the conversation; what
           *  the conversation left behind lives here. The panel reads the Jaina brand scope, so
           *  it brings that provider with it. */}
          {/* shrink-0: the panel bounds its own height, so it must not also be squeezed to
           *  nothing by the ads manager's flex-1 below it. */}
          <div className="shrink-0">
            <JainaBrandScopeProvider adAccountId={selectedAdAccount} brandId={brandProfileId}>
              <SavedDashboardsPanel />
            </JainaBrandScopeProvider>
          </div>
          <div ref={adsManagerShellRef} className="relative flex min-h-0 flex-1 overflow-hidden">
            <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
              {selectedAdAccount ? (
                <PaidMediaDashboard
                  brandId={brandProfileId}
                  adAccountId={selectedAdAccount}
                  platform={platform}
                  onPlatformChange={handlePlatformChange}
                  onCreateNewCampaign={handleCreateNewCampaign}
                />
              ) : (
                renderBlockedState()
              )}
            </div>

            <AnimatePresence initial={false}>
              {isAdsManagerOpen ? (
                <>
                  <motion.div
                    key="ads-manager-handle"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={uiText('resize_ads_manager_aca42ca')}
                    className="z-30 w-2 shrink-0 cursor-col-resize bg-border/70 transition-colors hover:bg-primary/50"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 8 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 28, mass: 0.8 }}
                    onPointerDown={handleCanvasResizeStart}
                  />
                  <motion.aside
                    key="ads-manager-panel"
                    className="relative min-h-0 shrink-0 overflow-hidden border-l border-border/70 bg-background/80"
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 24 }}
                    transition={{ type: 'spring', stiffness: 240, damping: 26, mass: 0.85 }}
                    style={{ width: canvasWidthPx }}
                  >
                    <div className="flex h-full min-h-0 flex-col">
                      <div className="flex items-center justify-between gap-2 border-b px-2 py-1.5">
                        <OpenAiCampaignBar
                          brandId={brandProfileId}
                          adAccountId={selectedAdAccount}
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0"
                          aria-label={uiText('close_ads_manager_b21089c')}
                          onClick={() => setIsAdsManagerOpen(false)}
                        >
                          <PanelRightClose className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="relative min-h-0 flex-1">
                        <ReactFlowProvider>
                          <CampaignCreativeActionsProvider value={handleGenerateCreative}>
                            <CampaignCanvas />
                          </CampaignCreativeActionsProvider>
                        </ReactFlowProvider>
                      </div>
                    </div>
                  </motion.aside>
                </>
              ) : null}
            </AnimatePresence>
          </div>
        </TabsContent>

        <TabsContent value="performance" className="box-border min-h-0 flex-1 overflow-hidden">
          {selectedAdAccount ? (
            <OptimizerTab
              brandId={brandProfileId}
              adAccountId={selectedAdAccount}
              platform={platform}
              onSelectAdAccount={handleUserSelectAdAccount}
            />
          ) : (
            renderBlockedState()
          )}
        </TabsContent>

        <TabsContent value="campaigns" className="box-border min-h-0 flex-1 overflow-hidden">
          {!selectedAdAccount ? (
            renderBlockedState()
          ) : platform === 'meta' ? (
            <CampaignsTab
              key={`${brandProfileId}:${selectedAdAccount}`}
              brandId={brandProfileId}
              adAccountId={selectedAdAccount}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-4 text-muted-foreground text-sm">
              {uiText('campaign_controls_are_available_for_meta_ad_a_fcb7c42')}
            </div>
          )}
        </TabsContent>

        <TabsContent
          value="jaina"
          className="box-border flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <JainaBrandScopeProvider adAccountId={selectedAdAccount} brandId={brandProfileId}>
            <div
              ref={canvasShellRef}
              className={cn(
                'relative flex min-h-0 flex-1 overflow-hidden',
                isJainaFullscreen && 'fixed inset-0 z-50 bg-background',
              )}
            >
              <div className="min-h-0 min-w-0 flex-1">
                <JainaChatSurface
                  brandProfileId={brandProfileId}
                  brandName={brandName}
                  adAccountId={jainaAccountPending ? null : selectedAdAccount}
                  campaignId={selectedCampaign}
                  userId={user?.id ?? null}
                  initialSessionId={jainaSessionIdParam}
                  campaignCanvasPayload={campaignCanvasPayload}
                  requestedCreative={creativeRequest}
                  onCreativeRequestConsumed={() => setCreativeRequest(null)}
                  initialPrompt={jainaInitialPrompt}
                  onInitialPromptConsumed={clearJainaPrompt}
                  platform={jainaPlatform}
                  startNewConversation={jainaNewConversation}
                  onCanvasActionApplied={handleCanvasActionApplied}
                  onScaffoldFocus={handleScaffoldFocus}
                  onLiveChangeFocus={handleLiveChangeFocus}
                  onPortfolioFocus={handlePortfolioFocus}
                  autoSendPrompt={companionTurn}
                  onAutoSendConsumed={clearCompanionTurn}
                  onRunInFlightChange={setJainaRunInFlight}
                  operatorActionRequest={companionDeploy.request}
                  onOperatorActionConsumed={companionDeploy.consumed}
                  onOperatorActionSettled={companionDeploy.settled}
                  onOpenAccountRead={handleOpenAccountRead}
                  goalsAccessEnabled={goalsAccessEnabled}
                  showAccountScope={false}
                  className="rounded-none border-none bg-transparent backdrop-blur-none"
                />
              </div>

              <AnimatePresence initial={false}>
                {isCanvasOpen ? (
                  <>
                    <motion.div
                      key="canvas-handle"
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={uiText('resize_campaign_canvas_8bc4257')}
                      className="z-30 w-2 shrink-0 cursor-col-resize bg-border/70 transition-colors hover:bg-primary/50"
                      initial={{ opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      transition={{ type: 'spring', stiffness: 260, damping: 28, mass: 0.8 }}
                      onPointerDown={handleCanvasResizeStart}
                    />
                    <motion.aside
                      key="canvas-panel"
                      className="relative min-h-0 shrink-0 overflow-hidden border-l border-border/70 bg-background/80"
                      initial={{ opacity: 0, x: 24 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 24 }}
                      transition={{ type: 'spring', stiffness: 240, damping: 26, mass: 0.85 }}
                      style={{
                        width: canvasWidthPx,
                        boxShadow: isResizingCanvas
                          ? 'inset 0 0 0 1px color-mix(in srgb, var(--primary) 35%, transparent)'
                          : undefined,
                      }}
                    >
                      <motion.div
                        className="absolute inset-0 p-0.5"
                        initial={{ opacity: 0.6 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.2 }}
                      >
                        <CampaignCreativeActionsProvider value={handleGenerateCreative}>
                          {companionPortfolio ? (
                            <PortfolioCompanion
                              key={companionPortfolio.messageId}
                              portfolio={companionPortfolio.portfolio}
                              versionsByRow={companionPortfolio.versionsByRow}
                            />
                          ) : companionLiveChange ? (
                            <LiveChangeCompanion
                              key={companionLiveChange.preview.partId}
                              preview={companionLiveChange.preview}
                              pendingDecision={companionLiveChange.pendingDecision}
                              variants={companionLiveChange.variants}
                              decision={companionLiveChange.decision}
                              versions={companionLiveChange.versions}
                              {...(companionLiveChange.onDecide
                                ? { onDecide: companionLiveChange.onDecide }
                                : {})}
                              implementBlocked={jainaRunInFlight || companionTurn !== null}
                              {...(implementTurn
                                ? { onImplement: () => sendCompanionTurn(implementTurn) }
                                : {})}
                            />
                          ) : (
                            <ScaleCompanionCanvas
                              brandId={brandProfileId}
                              scaffoldId={companionScaffoldId}
                              viewContext={companionViewContext}
                              viewTaskKey={companionViewTask}
                              structureDiff={companionStructureDiff}
                              versions={companionScaffoldVersions}
                              onSend={sendCompanionTurn}
                              onDeploy={companionDeploy.requestDeploy}
                              deployInFlight={companionDeploy.inFlight}
                              deployRefusal={companionDeploy.refusal}
                            />
                          )}
                        </CampaignCreativeActionsProvider>
                      </motion.div>
                    </motion.aside>
                  </>
                ) : null}
              </AnimatePresence>
            </div>
          </JainaBrandScopeProvider>
        </TabsContent>

        <TabsContent
          value="conversions"
          className="box-border min-h-0 flex-1 overflow-y-auto px-[var(--app-shell-pad-inline)] py-4"
        >
          {selectedAdAccount ? (
            <div className="mx-auto w-full max-w-4xl">
              <ConversionsApiSection key={brandProfileId} brandId={brandProfileId} />
            </div>
          ) : (
            renderBlockedState()
          )}
        </TabsContent>

        <TabsContent
          value="creative-insights"
          className="box-border min-h-0 flex-1 overflow-y-auto px-[var(--app-shell-pad-inline)] py-4"
        >
          {creativeInsightsAvailable ? (
            <div className="w-full">
              <CreativeInsightsPage adAccountId={selectedAdAccount} brandId={brandProfileId} />
            </div>
          ) : !selectedAdAccount ? (
            renderBlockedState()
          ) : (
            <div className="flex h-full items-center justify-center p-4 text-muted-foreground text-sm">
              {uiText('creative_insights_reads_meta_ad_accounts_5491d36')}
            </div>
          )}
        </TabsContent>

        <TabsContent value="reports" className="box-border min-h-0 flex-1 overflow-y-auto">
          <ClientReportsTab key={brandProfileId} brandId={brandProfileId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
