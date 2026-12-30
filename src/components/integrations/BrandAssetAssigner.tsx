'use client';

import { useTranslations } from 'next-intl';
import { useUiErrorMessage } from '@/i18n/errors';

// Shared "tag accounts to this brand" surface. Connects providers via OAuth and
// assigns the resulting accounts to a brand profile. Used by the onboarding
// integrations step and the dedicated /integrations quick-assign route. Keep this
// component onboarding-agnostic: callers supply the brand id, optional header
// chrome, an optional footer, and an optional telemetry sink.

import { motion, useReducedMotion } from 'motion/react';
import {
  type ReactElement,
  type ReactNode,
  useCallback,
  useId,
  useMemo,
  useState,
  useTransition,
} from 'react';
import { applyBrandIntegrationAssignmentsAction } from '@/app/[locale]/(post-auth)/settings/integrations/actions';
import { ChevronDown, Plug, Plus, Spinner } from '@/components/icons';
import type { PlatformKey } from '@/components/onboarding/platforms';
import {
  isProviderComingSoon,
  PLATFORM_ICONS,
  PLATFORM_LABELS,
  PROVIDER_GROUP_ICONS,
  PROVIDER_GROUP_LABELS,
  PROVIDER_GROUPS,
  type ProviderGroup,
} from '@/components/settings/shell/platformIcons';
import {
  IntegrationItemRow,
  IntegrationSwitcher,
  type IntegrationSwitcherData,
  type IntegrationSwitcherItem,
  type IntegrationSwitcherTab,
} from '@/components/shadcn-studio/card/integration-switcher';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useToast } from '@/components/ui/ToastProvider';
import { useBrandAssignedAccountIds } from '@/hooks/useBrandAssignedAccountIds';
import { useMetaAutoResync } from '@/hooks/useMetaAutoResync';
import {
  assignBrandIntegrationAccount,
  type GoogleProduct,
  type LinkedInSyncMode,
  type MetaSyncMode,
  startGoogleSync,
  startLinkedInSync,
  startMetaSync,
  startTikTokSync,
  startXSync,
  type UserIntegrationAssetRow,
  unassignBrandIntegrationAccount,
  useUserIntegrationAssets,
} from '@/lib/api/integrations';
import { collapseUserIntegrationAssets } from '@/lib/integrations/externalAccountDedup';
import { isHigherPrivilegeRole, isReadOnlyMetaRole } from '@/lib/integrations/metaRole';
import { mapIntegrationTypeToPlatformKey } from '@/lib/integrations/platform';
import { openCenteredPopup, waitForOAuthCompletion } from '@/lib/popup';
import { cn } from '@/lib/utils';

export type AssignerTrackEvent =
  | 'asset_assigned'
  | 'asset_unassigned'
  | 'assets_cleared'
  | 'oauth_started'
  | 'oauth_completed'
  | 'oauth_failed';

export type AssignerHeaderState = {
  assignedCount: number;
  clearAll: () => void;
  clearing: boolean;
};

// Resolves both tab ids (a PlatformKey, or META_TAB_ID for the collapsed Meta
// tab) and provider-group ids to the OAuth provider that owns them.
const PROVIDER_GROUP_BY_ID: Record<string, ProviderGroup> = {
  meta: 'facebook',
  facebook: 'facebook',
  instagram: 'facebook',
  threads: 'facebook',
  googleAds: 'google',
  youtube: 'google',
  dv360: 'google',
  googleAnalytics: 'google',
  google: 'google',
  tiktok: 'tiktok',
  linkedin: 'linkedin',
  x: 'x',
};

const META_PLATFORMS: ReadonlySet<PlatformKey> = new Set(['facebook', 'instagram', 'threads']);
const META_TAB_ID = 'meta';

// A Google tab's own "Sync more" asks Google for that product alone; the Google button in the
// connect menu has no tab behind it and keeps the all-products consent.
const GOOGLE_PRODUCT_BY_TAB: Partial<Record<string, GoogleProduct>> = {
  youtube: 'youtube',
  googleAds: 'ads',
  dv360: 'dv360',
  googleAnalytics: 'analytics',
};

type SyncOptions = {
  linkedinMode?: LinkedInSyncMode;
  metaMode?: MetaSyncMode;
  googleProduct?: GoogleProduct;
};

/** What signing in to each provider brings. Kept literal so the message scopes find the keys. */
const PROVIDER_ABOUT_KEYS = {
  facebook: 'accountsMenuMeta',
  google: 'accountsMenuGoogle',
  tiktok: 'accountsMenuTiktok',
  linkedin: 'accountsMenuLinkedin',
  x: 'accountsMenuX',
  openai: 'accountsMenuOpenai',
} as const satisfies Record<ProviderGroup, string>;

const stagger = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.06, delayChildren: 0.05 } },
};

const item = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] as const } },
};

function countAssetsForGroup(assets: UserIntegrationAssetRow[], group: ProviderGroup): number {
  let count = 0;
  for (const asset of assets) {
    const platform = mapIntegrationTypeToPlatformKey(asset.type);
    if (!platform) continue;
    if (PROVIDER_GROUP_BY_ID[platform] === group) count += 1;
  }
  return count;
}

function buildOAuthCallbackUrl(group: ProviderGroup, brandId: string): string {
  if (typeof window === 'undefined') return '';
  const url = new URL('/integrations/callback', window.location.origin);
  url.searchParams.set('provider', group);
  url.searchParams.set('context', brandId);
  return url.toString();
}

function buildAssetItem(
  asset: UserIntegrationAssetRow,
  platform: PlatformKey,
  assignedSet: Set<string>,
  t: ReturnType<typeof useTranslations<'common'>>,
): IntegrationSwitcherItem {
  const name = asset.name?.trim() || asset.external_account_id || t('m_5c0de372dc');
  return {
    id: asset.id,
    // The id goes under the name: beside it, a long one pushes the name out of a phone's width.
    code: '',
    subtitle: asset.external_account_id ?? asset.id.slice(0, 8),
    title: asset.type === 'linkedin_member' ? t('linkedin_personal_profile', { name }) : name,
    icon: PLATFORM_ICONS[platform] ?? Plug,
    status: assignedSet.has(asset.id) ? 'checked' : 'copy',
  };
}

type ClassifiedAssets = {
  metaAssets: UserIntegrationAssetRow[];
  otherByPlatform: Map<PlatformKey, UserIntegrationAssetRow[]>;
};

function classifyAssets(userAssets: UserIntegrationAssetRow[]): ClassifiedAssets {
  const metaAssets: UserIntegrationAssetRow[] = [];
  const otherByPlatform = new Map<PlatformKey, UserIntegrationAssetRow[]>();
  for (const asset of userAssets) {
    const platform = mapIntegrationTypeToPlatformKey(asset.type);
    if (!platform) continue;
    if (META_PLATFORMS.has(platform)) {
      metaAssets.push(asset);
    } else {
      const existing = otherByPlatform.get(platform) ?? [];
      existing.push(asset);
      otherByPlatform.set(platform, existing);
    }
  }
  return { metaAssets, otherByPlatform };
}

function adAccountKeyFor(asset: UserIntegrationAssetRow): string {
  return asset.ad_account_id ?? asset.external_account_id?.replace(/^act_/, '') ?? asset.id;
}

function buildMetaItems(
  metaAssets: UserIntegrationAssetRow[],
  assignedSet: Set<string>,
  t: ReturnType<typeof useTranslations<'common'>>,
): { items: IntegrationSwitcherItem[]; childrenByParent: Map<string, string[]> } {
  // #155: the same ad account reachable via two logins arrives as two rows
  // sharing an ad_account_id. Collapse by real ad-account id, keeping the
  // highest-privilege login's row so the account stays fully actionable.
  const adAccountByKey = new Map<string, UserIntegrationAssetRow>();
  const childrenByAdAccountKey = new Map<string, UserIntegrationAssetRow[]>();
  const orphans: UserIntegrationAssetRow[] = [];

  for (const asset of metaAssets) {
    const isAdAccount =
      mapIntegrationTypeToPlatformKey(asset.type) === 'facebook' &&
      (asset.type ?? '').toLowerCase().includes('ad_account');
    if (isAdAccount) {
      const key = adAccountKeyFor(asset);
      const existing = adAccountByKey.get(key);
      if (!existing || isHigherPrivilegeRole(asset.role ?? 'unknown', existing.role ?? 'unknown')) {
        adAccountByKey.set(key, asset);
      }
      continue;
    }
    if (asset.ad_account_id) {
      const existing = childrenByAdAccountKey.get(asset.ad_account_id) ?? [];
      existing.push(asset);
      childrenByAdAccountKey.set(asset.ad_account_id, existing);
    } else {
      orphans.push(asset);
    }
  }

  const adAccounts = Array.from(adAccountByKey.values()).sort((a, b) =>
    (a.name ?? '').localeCompare(b.name ?? ''),
  );
  orphans.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));

  const items: IntegrationSwitcherItem[] = [];
  const childrenByParent = new Map<string, string[]>();

  for (const adAccount of adAccounts) {
    const childKey = adAccountKeyFor(adAccount);
    const childRows = (childrenByAdAccountKey.get(childKey) ?? []).slice();
    childRows.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
    const childItems = childRows.map((child) =>
      buildAssetItem(
        child,
        mapIntegrationTypeToPlatformKey(child.type) ?? 'facebook',
        assignedSet,
        t,
      ),
    );
    const item = buildAssetItem(adAccount, 'facebook', assignedSet, t);
    items.push({
      ...item,
      subtitle: isReadOnlyMetaRole(adAccount.role)
        ? `${t('read_only_72bb908')} · ${item.subtitle}`
        : item.subtitle,
      children: childItems.length > 0 ? childItems : undefined,
    });
    if (childItems.length > 0) {
      childrenByParent.set(
        adAccount.id,
        childRows.map((c) => c.id),
      );
    }
    childrenByAdAccountKey.delete(childKey);
  }

  // Children whose parent ad-account isn't in the user's synced list — surface them flat at the bottom.
  for (const [, childRows] of childrenByAdAccountKey) {
    for (const child of childRows) orphans.push(child);
  }
  orphans.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));

  for (const orphan of orphans) {
    const platform = mapIntegrationTypeToPlatformKey(orphan.type) ?? 'facebook';
    items.push(buildAssetItem(orphan, platform, assignedSet, t));
  }

  return { items, childrenByParent };
}

// The provider chips are derived from assets the user has already synced, so
// they can never offer a provider that isn't connected yet. This is the one
// control that can, and it has to hang off the populated tab row as well as the
// empty state — otherwise a user with a single Meta connection is stuck with
// Meta forever.
export function ProviderConnectMenu({
  onConnect,
  syncingGroups,
  children,
}: {
  onConnect: (group: ProviderGroup, options?: SyncOptions) => void;
  syncingGroups: Set<string>;
  /** Single element: it becomes the popover trigger via Base UI `render`. */
  children?: ReactElement;
}) {
  const uiText = useTranslations('common');
  const tCompetitor = useTranslations('competitor');
  return (
    <Popover>
      <PopoverTrigger
        render={
          children ?? (
            <button
              type="button"
              aria-label={uiText('connect_a_provider_a002b3f')}
              className="inline-flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-8"
            >
              <Plus className="h-4 w-4" />
            </button>
          )
        }
      />
      <PopoverContent
        align="end"
        collisionPadding={16}
        aria-label={uiText('connect_a_provider_a002b3f')}
        className="max-h-(--available-height) w-[min(26rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-2"
      >
        <div className="px-2 py-1.5">
          <p className="text-sm font-semibold text-foreground">
            {uiText('connect_a_provider_a002b3f')}
          </p>
          <p className="text-xs text-muted-foreground">{tCompetitor('accountsMenuHint')}</p>
        </div>
        <div className="mt-1 space-y-1">
          {PROVIDER_GROUPS.map((group) => (
            <ProviderConnectRow
              key={group}
              group={group}
              syncing={syncingGroups.has(group)}
              onConnect={onConnect}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** One provider: what signing in brings, and every way to sign in, wrapping instead of clipping. */
function ProviderConnectRow({
  group,
  syncing,
  onConnect,
  compact = false,
}: {
  group: ProviderGroup;
  syncing: boolean;
  onConnect: (group: ProviderGroup, options?: SyncOptions) => void;
  compact?: boolean;
}) {
  const uiText = useTranslations('common');
  const tCompetitor = useTranslations('competitor');
  const id = useId();
  const comingSoon = isProviderComingSoon(group);
  const Icon = PROVIDER_GROUP_ICONS[group];
  // No sign-in exists here for a provider that takes an API key, so no button pretends there is.
  const canSignIn = !comingSoon && group in PROVIDER_GROUP_BY_ID;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would change how the row lays out
    <div
      role="group"
      aria-label={compact ? PROVIDER_GROUP_LABELS[group] : undefined}
      aria-labelledby={compact ? undefined : `${id}-name`}
      aria-describedby={`${id}-about`}
      className={cn(
        compact
          ? 'space-y-2'
          : 'grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-md px-2 py-2.5',
        comingSoon ? 'opacity-60' : !compact && 'hover:bg-muted/40',
      )}
    >
      {!compact ? (
        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <Icon className="h-4 w-4" />
        </span>
      ) : null}
      <div className="min-w-0">
        {!compact ? (
          <div className="flex flex-wrap items-center gap-2">
            <p id={`${id}-name`} className="text-sm font-medium text-foreground">
              {PROVIDER_GROUP_LABELS[group]}
            </p>
            {comingSoon ? (
              <Badge variant="secondary" className="h-4 px-1.5 text-2xs">
                {uiText('coming_soon_4f7d640')}
              </Badge>
            ) : null}
          </div>
        ) : null}
        <p id={`${id}-about`} className="break-words text-xs text-muted-foreground">
          {tCompetitor(PROVIDER_ABOUT_KEYS[group])}
        </p>
      </div>
      {canSignIn ? (
        <div className={cn(!compact && 'col-start-2', 'flex flex-wrap items-center gap-2')}>
          {group === 'facebook' ? (
            <>
              <ConnectButton primary syncing={syncing} onClick={() => onConnect(group)}>
                Facebook
              </ConnectButton>
              <ConnectButton
                disabled={syncing}
                describedBy={`${id}-instagram`}
                onClick={() => onConnect(group, { metaMode: 'instagram' })}
              >
                {uiText('instagram_only_b525f98')}
              </ConnectButton>
            </>
          ) : group === 'google' ? (
            // YouTube only = a consent for YouTube alone. The Google button keeps every
            // product (Ads, YouTube, DV360, Analytics) in one consent.
            <>
              <ConnectButton syncing={syncing} onClick={() => onConnect(group)}>
                Google
              </ConnectButton>
              <ConnectButton
                disabled={syncing}
                onClick={() => onConnect(group, { googleProduct: 'youtube' })}
              >
                {uiText('youtube_only_connect')}
              </ConnectButton>
            </>
          ) : group === 'linkedin' ? (
            // LinkedIn Ads and LinkedIn Organic are separate OAuth apps
            // with separate scopes, so neither can stand in for the other.
            <>
              <ConnectButton
                disabled={syncing}
                onClick={() => onConnect(group, { linkedinMode: 'paid' })}
              >
                {uiText('m_13bad3d96f')}
              </ConnectButton>
              <ConnectButton
                disabled={syncing}
                onClick={() => onConnect(group, { linkedinMode: 'organic' })}
              >
                {uiText('organic_89b8cb6')}
              </ConnectButton>
            </>
          ) : (
            <ConnectButton syncing={syncing} onClick={() => onConnect(group)}>
              {syncing ? uiText('m_fd3e796994') : uiText('connect_1a2303e')}
            </ConnectButton>
          )}
        </div>
      ) : null}
      {canSignIn && group === 'google' ? (
        <p className={cn(!compact && 'col-start-2', 'text-xs text-muted-foreground')}>
          {uiText('youtube_unverified_app_hint')}
        </p>
      ) : null}
      {canSignIn && group === 'facebook' ? (
        // Instagram only = Business Login for Instagram, for an Instagram professional
        // account with no Facebook Page behind it. It cannot publish, and that is said
        // here because a tooltip never shows on a phone.
        <p
          id={`${id}-instagram`}
          className={cn(!compact && 'col-start-2', 'text-xs text-muted-foreground')}
        >
          {uiText('m_cad8dacc5a')}
        </p>
      ) : null}
    </div>
  );
}

function ConnectButton({
  children,
  onClick,
  primary = false,
  syncing = false,
  disabled = syncing,
  describedBy,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  /** This button's own sign-in is in flight. */
  syncing?: boolean;
  disabled?: boolean;
  describedBy?: string;
}) {
  return (
    <Button
      variant={primary ? 'default' : 'outline'}
      className="h-auto min-h-11 max-w-full whitespace-normal px-3 text-xs sm:min-h-8"
      aria-busy={syncing || undefined}
      aria-describedby={describedBy}
      onClick={onClick}
      disabled={disabled}
    >
      {syncing ? (
        <Spinner className="size-3 motion-safe:animate-spin" />
      ) : (
        <Plus className="size-3" />
      )}
      {children}
    </Button>
  );
}

export type BrandAssetAssignerProps = {
  brandId: string;
  onTrack?: (
    event: AssignerTrackEvent,
    payload?: Record<string, string | number | boolean | null | undefined>,
  ) => void;
  inlineProviders?: boolean;
  renderHeader?: (state: AssignerHeaderState) => ReactNode;
  footer?: ReactNode;
  className?: string;
};

export function BrandAssetAssigner({
  brandId,
  onTrack,
  renderHeader,
  inlineProviders = false,
  footer,
  className,
}: BrandAssetAssignerProps) {
  const getUiErrorMessage = useUiErrorMessage();

  const uiText = useTranslations('common');
  const { show } = useToast();
  const reduceMotion = useReducedMotion();

  const {
    data: userAssets = [],
    isLoading: assetsLoading,
    refetch: refetchUserAssets,
  } = useUserIntegrationAssets();
  const { assignedIds, refresh: refreshAssigned } = useBrandAssignedAccountIds(brandId);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [syncingTabIds, setSyncingTabIds] = useState<Set<string>>(new Set());
  const [clearing, startClearing] = useTransition();

  const { tabs, data, childrenByParent, memberIdsById } = useMemo(() => {
    // One account reached through two logins is listed once (newest live login, or the one the
    // brand already links); it reads linked when any of its rows is.
    const linkedSet = new Set(assignedIds);
    const collapsed = collapseUserIntegrationAssets(userAssets, linkedSet);
    const memberIdsById = new Map(
      collapsed.map((group) => [group.primary.id, group.members.map((member) => member.id)]),
    );
    const assignedSet = new Set(
      collapsed
        .filter((group) => group.members.some((member) => linkedSet.has(member.id)))
        .map((group) => group.primary.id),
    );
    const { metaAssets, otherByPlatform } = classifyAssets(collapsed.map((group) => group.primary));

    const tabs: IntegrationSwitcherTab[] = [];
    const data: IntegrationSwitcherData = {};
    let childrenByParent = new Map<string, string[]>();

    if (metaAssets.length > 0) {
      const meta = buildMetaItems(metaAssets, assignedSet, uiText);
      tabs.push({
        id: META_TAB_ID,
        name: 'Meta',
        icon: PROVIDER_GROUP_ICONS.facebook,
      });
      data[META_TAB_ID] = meta.items;
      childrenByParent = meta.childrenByParent;
    }

    const otherKeys = Array.from(otherByPlatform.keys()).sort((a, b) =>
      (PLATFORM_LABELS[a] ?? a).localeCompare(PLATFORM_LABELS[b] ?? b),
    );
    for (const key of otherKeys) {
      tabs.push({
        id: key,
        name: PLATFORM_LABELS[key] ?? key,
        icon: PLATFORM_ICONS[key] ?? Plug,
      });
      const items = (otherByPlatform.get(key) ?? [])
        .map((asset) => buildAssetItem(asset, key, assignedSet, uiText))
        .sort((a, b) => a.title.localeCompare(b.title));
      data[key] = items;
    }

    return { tabs, data, childrenByParent, memberIdsById };
  }, [userAssets, assignedIds, uiText]);

  // #154 fingerprint: Meta is connected (pages/IG synced) but no ad account came
  // through. Precise so a never-connected user never triggers a no-op resync.
  const metaConnectedButNoAdAccounts = useMemo(() => {
    let hasMetaAsset = false;
    let hasMetaAdAccount = false;
    for (const asset of userAssets) {
      const platform = mapIntegrationTypeToPlatformKey(asset.type);
      if (platform && META_PLATFORMS.has(platform)) {
        hasMetaAsset = true;
        if ((asset.type ?? '').toLowerCase().includes('ad_account')) hasMetaAdAccount = true;
      }
    }
    return hasMetaAsset && !hasMetaAdAccount;
  }, [userAssets]);

  const { isResyncing, resyncError, triggerResync } = useMetaAutoResync({
    enabled: !assetsLoading,
    isMetaEmpty: metaConnectedButNoAdAccounts,
    onResynced: async () => {
      await refetchUserAssets();
    },
  });

  const markPending = useCallback((ids: string[], pending: boolean) => {
    setPendingIds((prev) => {
      const draft = new Set(prev);
      for (const id of ids) {
        if (pending) draft.add(id);
        else draft.delete(id);
      }
      return draft;
    });
  }, []);

  const handleToggle = useCallback(
    async (tabId: string, assetId: string, next: boolean) => {
      const assignedSet = new Set(assignedIds);
      const membersOf = (id: string) => memberIdsById.get(id) ?? [id];
      const isLinked = (id: string) => membersOf(id).some((memberId) => assignedSet.has(memberId));
      const cascadeChildren = next
        ? (childrenByParent.get(assetId) ?? []).filter((childId) => !isLinked(childId))
        : [];
      const allIds = [assetId, ...cascadeChildren];
      // Unlinking a collapsed account unlinks it through every login that links it.
      const linkedMembers = membersOf(assetId).filter((memberId) => assignedSet.has(memberId));
      const unlinkIds = linkedMembers.length > 0 ? linkedMembers : [assetId];

      markPending(allIds, true);
      try {
        if (next) {
          await Promise.all(allIds.map((id) => assignBrandIntegrationAccount(brandId, id)));
          onTrack?.('asset_assigned', { provider: tabId, cascaded: cascadeChildren.length });
        } else {
          await Promise.all(unlinkIds.map((id) => unassignBrandIntegrationAccount(brandId, id)));
          onTrack?.('asset_unassigned', { provider: tabId });
        }
        await refreshAssigned();
      } catch (error) {
        show({
          title: next ? uiText('m_6677ee5f36') : uiText('m_6aabc0687b'),
          description: getUiErrorMessage(error),
          variant: 'error',
        });
      } finally {
        markPending(allIds, false);
      }
    },
    [
      brandId,
      assignedIds,
      childrenByParent,
      memberIdsById,
      refreshAssigned,
      show,
      markPending,
      onTrack,
      uiText,
      getUiErrorMessage,
    ],
  );

  const markSyncing = useCallback((ids: string[], syncing: boolean) => {
    setSyncingTabIds((prev) => {
      const draft = new Set(prev);
      for (const id of ids) {
        if (syncing) draft.add(id);
        else draft.delete(id);
      }
      return draft;
    });
  }, []);

  const handleSync = useCallback(
    async (tabId: string, options?: SyncOptions) => {
      const group = PROVIDER_GROUP_BY_ID[tabId];
      if (!group) {
        show({
          title: uiText('m_ad08938d23'),
          description: uiText('m_8a6ca0adfa'),
          variant: 'error',
        });
        return;
      }

      const providerLabel = PROVIDER_GROUP_LABELS[group];

      if (isProviderComingSoon(group)) {
        show({
          title: uiText('m_c72115024b', { v0: String(providerLabel) }),
          description: uiText('m_6610e68cdd'),
          variant: 'info',
        });
        return;
      }

      const beforeCount = countAssetsForGroup(userAssets, group);
      const linkedinMode = options?.linkedinMode ?? 'paid';

      // Both ids are marked so the tab's own "Sync more from …" button and the
      // connect menu's row show the same in-flight state.
      markSyncing([tabId, group], true);
      let cleanup: (() => void) | undefined;
      try {
        const callbackUrl = buildOAuthCallbackUrl(group, brandId);
        const syncResponse =
          group === 'facebook'
            ? await startMetaSync(callbackUrl, { mode: options?.metaMode })
            : group === 'tiktok'
              ? await startTikTokSync(callbackUrl)
              : group === 'linkedin'
                ? await startLinkedInSync(callbackUrl, { mode: linkedinMode })
                : group === 'x'
                  ? await startXSync(callbackUrl)
                  : await startGoogleSync(callbackUrl, {
                      product: options?.googleProduct ?? GOOGLE_PRODUCT_BY_TAB[tabId],
                    });
        const expectedState = 'state' in syncResponse ? syncResponse.state : null;

        onTrack?.('oauth_started', { provider: group });

        const popupTitle =
          group === 'linkedin'
            ? `Connect LinkedIn ${linkedinMode === 'organic' ? 'Organic' : 'Ads'}`
            : group === 'facebook' && options?.metaMode === 'instagram'
              ? 'Connect Instagram'
              : `Connect ${providerLabel}`;
        const popup = openCenteredPopup(syncResponse.url, popupTitle, 600, 700);
        if (!popup) {
          show({
            title: uiText('m_6b181a07df'),
            description: uiText('m_7e55b4b02d'),
            variant: 'error',
          });
          return;
        }

        const abortCtrl = new AbortController();
        const timeoutId = window.setTimeout(() => {
          try {
            popup.close();
          } catch {
            /* ignore */
          }
          abortCtrl.abort();
        }, 120000);
        cleanup = () => {
          try {
            abortCtrl.abort();
          } catch {
            /* ignore */
          }
          window.clearTimeout(timeoutId);
        };

        type Msg = {
          type: string;
          provider: string | null;
          context?: string;
          message?: string;
          state?: string | null;
          warning?: string | null;
        };
        // Races postMessage against the callback page's BroadcastChannel post,
        // which is the only signal that survives Google's own
        // Cross-Origin-Opener-Policy severing window.opener on the popup.
        const result = await waitForOAuthCompletion<Msg>({
          popup,
          predicate: (m) =>
            m.provider === group &&
            m.context === brandId &&
            (!expectedState || m.state === expectedState),
          signal: abortCtrl.signal,
        });
        try {
          popup.close();
        } catch {
          /* ignore */
        }
        cleanup();

        const refreshed = await refetchUserAssets();
        await refreshAssigned();
        const afterCount = countAssetsForGroup(refreshed.data ?? userAssets, group);
        const added = Math.max(0, afterCount - beforeCount);

        if (result.warning === 'no_ads_accounts' || result.warning === 'ads_enrichment_failed') {
          show({
            title: uiText('connected_with_a_note_9b4378e'),
            description: uiText('m_3a9ab0f245'),
            variant: 'info',
          });
        } else if (result.warning === 'ga4_scope_missing') {
          show({
            title: uiText('connected_without_analytics_bc5710d'),
            description: uiText('google_analytics_access_was_not_granted_so_no_9bea59d'),
            variant: 'info',
          });
        } else if (result.warning === 'ga4_enrichment_failed') {
          show({
            title: uiText('connected_with_a_note_9b4378e'),
            description: uiText('m_b64e03cc36'),
            variant: 'info',
          });
        } else if (result.warning === 'meta_missing_publish_permission') {
          show({
            title: uiText('connected_with_a_note_9b4378e'),
            description: uiText('m_c10696156e'),
            variant: 'info',
          });
        } else if (result.warning === 'meta_partial_sync') {
          show({
            title: uiText('connected_with_a_note_9b4378e'),
            description: uiText('m_de111cb4b5'),
            variant: 'info',
          });
        } else if (added > 0) {
          show({
            title: uiText('m_dc1cabb877', { v0: String(providerLabel) }),
            description: uiText('m_2c6c98dffd', { v0: added }),
            variant: 'success',
          });
        } else {
          show({
            title: uiText('m_83908f6700', { v0: String(providerLabel) }),
            description: uiText('m_5902d4af6f'),
            variant: 'info',
          });
        }
        onTrack?.('oauth_completed', { provider: group });
      } catch (error) {
        onTrack?.('oauth_failed', {
          provider: group,
          message: getUiErrorMessage(error),
        });
        show({
          title: uiText('m_35a4791a79', { v0: String(providerLabel) }),
          description: getUiErrorMessage(error),
          variant: 'error',
        });
      } finally {
        try {
          cleanup?.();
        } catch {
          /* ignore */
        }
        markSyncing([tabId, group], false);
      }
    },
    [
      brandId,
      markSyncing,
      refetchUserAssets,
      refreshAssigned,
      show,
      userAssets,
      onTrack,
      uiText,
      getUiErrorMessage,
    ],
  );

  const handleClearAll = useCallback(() => {
    startClearing(async () => {
      try {
        await applyBrandIntegrationAssignmentsAction(brandId, []);
        await refreshAssigned();
        onTrack?.('assets_cleared');
      } catch (error) {
        show({
          title: uiText('m_4976ab5fe9'),
          description: getUiErrorMessage(error),
          variant: 'error',
        });
      }
    });
  }, [brandId, refreshAssigned, show, onTrack, uiText, getUiErrorMessage]);

  const syncLabel = useCallback(
    (tabId: string, hasItems: boolean) => {
      const group = PROVIDER_GROUP_BY_ID[tabId];
      const providerLabel = group
        ? PROVIDER_GROUP_LABELS[group]
        : (PLATFORM_LABELS[tabId as PlatformKey] ?? tabId);
      return hasItems
        ? uiText('m_0e129b7cfb', { v0: String(providerLabel) })
        : uiText('m_fa78632e83', { v0: String(providerLabel) });
    },
    [uiText],
  );

  const isEmpty = !assetsLoading && tabs.length === 0;
  const [selectedProvider, setSelectedProvider] = useState<ProviderGroup | null>();
  const providerGroups = useMemo(() => {
    const rank = (group: ProviderGroup) => {
      const items = tabs.filter((tab) => PROVIDER_GROUP_BY_ID[tab.id] === group);
      const linked = (entries: IntegrationSwitcherItem[]): boolean =>
        entries.some((entry) => entry.status === 'checked' || linked(entry.children ?? []));
      return items.some((tab) => linked(data[tab.id] ?? [])) ? 2 : items.length ? 1 : 0;
    };
    return [...PROVIDER_GROUPS].sort((a, b) => rank(b) - rank(a));
  }, [tabs, data]);

  return (
    <motion.div
      variants={stagger}
      initial={reduceMotion ? false : 'hidden'}
      animate="visible"
      className={className ?? 'flex flex-1 flex-col gap-6'}
    >
      {renderHeader ? (
        <motion.div variants={item}>
          {renderHeader({ assignedCount: assignedIds.length, clearAll: handleClearAll, clearing })}
        </motion.div>
      ) : null}

      <motion.div variants={item} className="mx-auto w-full max-w-[880px]">
        {isResyncing ? (
          <div
            role="status"
            className="mb-3 flex items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-xs text-muted-foreground"
          >
            <span
              className="h-3 w-3 rounded-full border-2 motion-safe:animate-spin border-current border-t-transparent"
              aria-hidden
            />
            {uiText('m_203e9def72')}
          </div>
        ) : resyncError ? (
          <div
            role="alert"
            className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            <span>
              {uiText('m_b2cba8732a')}
              {resyncError}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 px-2 text-xs"
              onClick={triggerResync}
            >
              {uiText('retry_942087c')}
            </Button>
          </div>
        ) : metaConnectedButNoAdAccounts ? (
          <div
            role="status"
            className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
          >
            <span>{uiText('m_49db7187fa')}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 px-2 text-xs"
              onClick={triggerResync}
            >
              {uiText('m_d11f9ef6bf')}
            </Button>
          </div>
        ) : null}
        {inlineProviders ? null : isEmpty ? (
          <div className="rounded-2xl border border-dashed border-border/60 bg-muted/10 px-5 py-10 text-center">
            <Plug className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium text-foreground">{uiText('m_b65a21c8d5')}</p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
              {uiText('m_82528f08f3')}
            </p>
            <div className="mt-4 flex items-center justify-center">
              <ProviderConnectMenu onConnect={handleSync} syncingGroups={syncingTabIds}>
                <Button type="button" variant="outline" className="min-h-11 gap-2">
                  <Plus className="h-3.5 w-3.5" />
                  {uiText('connect_a_provider_a002b3f')}
                </Button>
              </ProviderConnectMenu>
            </div>
          </div>
        ) : (
          <IntegrationSwitcher
            integrations={tabs}
            data={data}
            onItemToggle={handleToggle}
            pendingItemIds={pendingIds}
            onSyncClick={handleSync}
            syncLabel={syncLabel}
            syncingTabIds={syncingTabIds}
            tabBarTrailing={
              <ProviderConnectMenu onConnect={handleSync} syncingGroups={syncingTabIds} />
            }
            // Account names wrap here: two that differ only at the end must stay tellable apart.
            className="max-w-none [&_[role=tabpanel]_.truncate]:whitespace-normal [&_[role=tabpanel]_.truncate]:[overflow-wrap:anywhere]"
            maxItemHeight="50vh"
            emptyState={<p className="text-xs text-muted-foreground">{uiText('m_61cf24c781')}</p>}
          />
        )}
      </motion.div>

      {inlineProviders ? (
        <InlineProviderChoices
          groups={providerGroups}
          selected={selectedProvider === undefined ? (providerGroups[0] ?? null) : selectedProvider}
          onSelect={setSelectedProvider}
          tabs={tabs}
          data={data}
          onToggle={handleToggle}
          pendingIds={pendingIds}
          syncing={syncingTabIds}
          onConnect={handleSync}
        />
      ) : null}
      {footer ? <motion.div variants={item}>{footer}</motion.div> : null}
    </motion.div>
  );
}

export function InlineProviderChoices({
  groups,
  selected,
  onSelect,
  tabs,
  data,
  onToggle,
  pendingIds,
  syncing,
  onConnect,
}: {
  groups: readonly ProviderGroup[];
  selected: ProviderGroup | null;
  onSelect: (group: ProviderGroup | null) => void;
  tabs: IntegrationSwitcherTab[];
  data: IntegrationSwitcherData;
  onToggle: (tabId: string, assetId: string, next: boolean) => void;
  pendingIds: Set<string>;
  syncing: Set<string>;
  onConnect: (group: ProviderGroup, options?: SyncOptions) => void;
}) {
  const t = useTranslations('competitor');
  const id = useId();
  const reduceMotion = useReducedMotion();
  const selectedTabs = tabs.filter((tab) => PROVIDER_GROUP_BY_ID[tab.id] === selected);
  return (
    <section
      aria-label={t('accountsAssignTitle')}
      className="divide-y divide-border/70 rounded-xl border border-border bg-foreground/[.025] p-1"
    >
      {groups.map((group) => {
        const Icon = PROVIDER_GROUP_ICONS[group];
        const active = selected === group;
        const connect = (
          <ProviderConnectRow
            group={group}
            syncing={syncing.has(group)}
            onConnect={onConnect}
            compact
          />
        );
        const panelId = `${id}-${group}`;
        return (
          <div key={group}>
            <button
              type="button"
              aria-expanded={active}
              aria-controls={panelId}
              onClick={() => onSelect(active ? null : group)}
              className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm font-medium text-foreground outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">{PROVIDER_GROUP_LABELS[group]}</span>
              <ChevronDown
                className={cn(
                  'size-4 text-muted-foreground motion-safe:transition-transform',
                  active && 'rotate-180',
                )}
                aria-hidden
              />
            </button>
            {active ? (
              <motion.div
                id={panelId}
                initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="space-y-3 px-2 pt-1 pb-4"
              >
                {selectedTabs.length ? (
                  <div className="space-y-2">
                    {selectedTabs.map((tab) => (
                      <div
                        key={tab.id}
                        className="[&_.truncate]:whitespace-normal [&_.truncate]:[overflow-wrap:anywhere]"
                      >
                        {selectedTabs.length > 1 && (
                          <h3 className="text-xs text-muted-foreground">{tab.name}</h3>
                        )}
                        {data[tab.id]?.map((item) => (
                          <IntegrationItemRow
                            key={item.id}
                            item={item}
                            activeIntegration={tab.id}
                            depth={0}
                            onItemToggle={onToggle}
                            pendingItemIds={pendingIds}
                          />
                        ))}
                      </div>
                    ))}
                    <details>
                      <summary className="cursor-pointer py-1 text-[12px] font-medium text-muted-foreground hover:text-foreground">
                        {t('accountsAddAnother')}
                      </summary>
                      {connect}
                    </details>
                  </div>
                ) : (
                  connect
                )}
              </motion.div>
            ) : (
              <div id={panelId} hidden />
            )}
          </div>
        );
      })}
    </section>
  );
}
