'use client';

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { refreshBrandIntegrationsAction } from '@/app/[locale]/(post-auth)/settings/integrations/actions';
import { Plug, Search, Spinner, TriangleAlert, X } from '@/components/icons';
import { AssignmentAccountList } from '@/components/integrations/internal/AssignmentAccountList';
import type { PlatformKey } from '@/components/onboarding/platforms';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { useMetaAutoResync } from '@/hooks/useMetaAutoResync';
import { useUiErrorMessage } from '@/i18n/errors';
import { Link, useRouter } from '@/i18n/navigation';
import { type UserIntegrationAssetRow, useUserIntegrationAssets } from '@/lib/api/integrations';
import { getMemberDisplayName } from '@/lib/brands/memberDisplay';
import {
  type AssignmentRefusal,
  assignmentChangeOf,
  hasAssignmentChange,
  saveAssignmentChanges,
} from '@/lib/integrations/assignmentChanges';
import { buildAssignmentSections, platformFirst } from '@/lib/integrations/assignmentGroups';
import type { BrandIntegrationSummary } from '@/lib/integrations/brandProfile';
import {
  alternateAccessOf,
  collapseUserIntegrationAssets,
} from '@/lib/integrations/externalAccountDedup';
import {
  getMetaSelectableAdAccountBundles,
  getSelectableAssetsFlatList,
  mergeSelectableAssetsWithBrandSummary,
} from '@/lib/integrations/selectableAssets';
import type { BrandMemberRow } from '@/lib/brands/members';
import type { SelectableAsset } from '@/lib/schemas/integrations';

export type AssignmentsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brandProfileId: string;
  summary: BrandIntegrationSummary;
  assignedIds: string[];
  // Optional: when not provided (e.g. onboarding flow), every row is treated as
  // owned by the caller and the "tagged by" UX is a no-op.
  members?: BrandMemberRow[];
  currentUserId?: string;
  onSaved?: () => Promise<void> | void;
  /** The platform the member came from; its accounts are listed first. */
  platform?: PlatformKey | null;
};

function getAssetSelectionId(asset: SelectableAsset): string | null {
  return asset.integration_account_id || asset.asset_pk || null;
}

export function AssignmentsDialog({
  open,
  onOpenChange,
  brandProfileId,
  summary,
  assignedIds,
  members = [],
  currentUserId = '',
  onSaved,
  platform = null,
}: AssignmentsDialogProps) {
  const getUiErrorMessage = useUiErrorMessage();

  const uiText = useTranslations('common');
  const uiLocale = useLocale();
  const { show } = useToast();
  const router = useRouter();
  const userAssetsQuery = useUserIntegrationAssets();
  const [isSaving, setIsSaving] = useState(false);
  const [query, setQuery] = useState('');

  // One account reached through two of the caller's logins arrives as two rows; it is listed
  // once, through the newest live login (or the one already linked), the rest kept as
  // `also_accessible_via`.
  const collapsedUserAssets = useMemo(
    () =>
      userAssetsQuery.data
        ? collapseUserIntegrationAssets(userAssetsQuery.data, new Set(assignedIds))
        : null,
    [userAssetsQuery.data, assignedIds],
  );

  const memberIdsByPrimaryId = useMemo(
    () =>
      new Map(
        (collapsedUserAssets ?? []).map((group) => [
          group.primary.id,
          group.members.map((member) => member.id),
        ]),
      ),
    [collapsedUserAssets],
  );

  const selectableAssetsData = useMemo(() => {
    if (!collapsedUserAssets) return null;
    const userAssets: SelectableAsset[] = collapsedUserAssets.map((group) => {
      const row: UserIntegrationAssetRow = group.primary;
      const alternates = alternateAccessOf(group);
      return {
        asset_pk: row.id,
        integration_account_id: row.id,
        external_id: row.external_account_id ?? row.id,
        type: row.type ?? 'unknown',
        name: row.name,
        business_id: null,
        ad_account_id: row.ad_account_id ?? null,
        role: row.role,
        also_accessible_via: alternates.length > 0 ? alternates : null,
      };
    });

    const response = {
      synced_at: new Date().toISOString(),
      stale: false,
      assets: userAssets,
      providers: {},
    };
    return mergeSelectableAssetsWithBrandSummary(response, summary);
  }, [collapsedUserAssets, summary]);

  const selectableAssets = useMemo(
    () => (selectableAssetsData ? getSelectableAssetsFlatList(selectableAssetsData) : []),
    [selectableAssetsData],
  );

  const metaBundles = useMemo(
    () => (selectableAssetsData ? getMetaSelectableAdAccountBundles(selectableAssetsData) : null),
    [selectableAssetsData],
  );

  const sections = useMemo(
    () => platformFirst(buildAssignmentSections(selectableAssetsData, metaBundles), platform),
    [selectableAssetsData, metaBundles, platform],
  );

  const totalSelectable = useMemo(() => {
    const ids = new Set<string>();
    sections.forEach((section) => {
      section.rows.forEach((row) => ids.add(row.selectionId));
      section.extraSelectionIds.forEach((id) => ids.add(id));
    });
    return ids.size;
  }, [sections]);

  // Map<integrationAccountId, ownerUserId> derived from the brand summary.
  // Accounts whose owner is someone other than the caller are "locked" — the
  // caller may see them but not toggle them.
  const ownerByAccountId = useMemo(() => {
    const map = new Map<string, string | null>();
    (Object.keys(summary) as PlatformKey[]).forEach((platformKey) => {
      summary[platformKey]?.accounts.forEach((account) => {
        map.set(account.integrationAccountId, account.ownerUserId);
      });
    });
    return map;
  }, [summary]);

  const isLockedForCaller = (id: string): boolean => {
    const owner = ownerByAccountId.get(id);
    return owner !== undefined && owner !== null && owner !== currentUserId;
  };

  const ownerCaption = (id: string): string | null => {
    if (!isLockedForCaller(id)) return null;
    return uiText('m_2895be94f7', {
      v0: String(getMemberDisplayName(members, ownerByAccountId.get(id) ?? null)),
    });
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: isLockedForCaller is a stable closure over ownerByAccountId + currentUserId, which are the listed deps; adding the function itself would re-run every render.
  const teammateAssignedIds = useMemo(
    () => assignedIds.filter((id) => isLockedForCaller(id)),
    [assignedIds, ownerByAccountId, currentUserId],
  );

  // #154 fingerprint: Meta connected (some Meta asset synced) but no ad account.
  const metaConnectedButNoAdAccounts = useMemo(() => {
    const rows = userAssetsQuery.data ?? [];
    let hasMetaAsset = false;
    let hasMetaAdAccount = false;
    for (const row of rows) {
      if ((row.type ?? '').startsWith('meta_')) {
        hasMetaAsset = true;
        if ((row.type ?? '').includes('ad_account')) hasMetaAdAccount = true;
      }
    }
    return hasMetaAsset && !hasMetaAdAccount;
  }, [userAssetsQuery.data]);

  const { isResyncing, resyncError, triggerResync } = useMetaAutoResync({
    enabled: open && !userAssetsQuery.isLoading,
    isMetaEmpty: metaConnectedButNoAdAccounts,
    onResynced: async () => {
      await userAssetsQuery.refetch();
    },
  });

  const [selectedById, setSelectedById] = useState<Record<string, boolean>>({});

  // biome-ignore lint/correctness/useExhaustiveDependencies: isLockedForCaller is stable per dialog open via its memo deps; re-seeding defaults only when open/assignedIds/selectableAssets change is intended.
  useEffect(() => {
    if (!open) return;
    const assignedSet = new Set(assignedIds);
    const defaults: Record<string, boolean> = {};
    selectableAssets.forEach((asset: SelectableAsset) => {
      const id = getAssetSelectionId(asset);
      // Teammate-owned rows are kept out of selectedById entirely; they're
      // preserved unchanged through teammateAssignedIds at save time.
      if (id && !isLockedForCaller(id)) {
        // A collapsed account reads linked when any of its logins' rows is linked.
        const memberIds = memberIdsByPrimaryId.get(id) ?? [id];
        defaults[id] = memberIds.some((memberId) => assignedSet.has(memberId));
      }
    });
    setSelectedById(defaults);
    setQuery('');
  }, [open, assignedIds, selectableAssets, memberIdsByPrimaryId]);

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const formatDate = (dateString: string) => {
    if (!mounted) return '—';
    return new Date(dateString).toLocaleString(uiLocale);
  };

  const desiredAssetIds = useMemo(() => {
    const ownedSelected = Object.entries(selectedById)
      .filter(([, selected]) => selected)
      .map(([id]) => id);
    return Array.from(new Set([...ownedSelected, ...teammateAssignedIds]));
  }, [selectedById, teammateAssignedIds]);

  // Only what the person changed is saved; a link the dialog holds no choice for never moves.
  const change = useMemo(
    () => assignmentChangeOf(assignedIds, selectedById, memberIdsByPrimaryId),
    [assignedIds, selectedById, memberIdsByPrimaryId],
  );
  const hasChanges = hasAssignmentChange(change);

  // The name a refusal shows: the row's, also for a link the row stands for through another login.
  const nameById = useMemo(() => {
    const names = new Map<string, string>();
    (Object.keys(summary) as PlatformKey[]).forEach((platformKey) => {
      summary[platformKey]?.accounts.forEach((account) => {
        names.set(account.integrationAccountId, account.alias || account.name);
      });
    });
    selectableAssets.forEach((asset: SelectableAsset) => {
      const id = getAssetSelectionId(asset);
      if (!id || !asset.name) return;
      for (const linkId of memberIdsByPrimaryId.get(id) ?? [id]) names.set(linkId, asset.name);
    });
    return names;
  }, [summary, selectableAssets, memberIdsByPrimaryId]);

  const refusalText = (refused: AssignmentRefusal[]): string => {
    const lines = refused.slice(0, 3).map(({ integrationAccountId, code }) => {
      const v0 = nameById.get(integrationAccountId) ?? uiText('assign_account_fallback');
      if (code === 'assign_not_allowed') return uiText('assign_refused_add_not_allowed', { v0 });
      if (code === 'account_not_found') return uiText('assign_refused_not_found', { v0 });
      if (code === 'remove_not_allowed') return uiText('assign_refused_remove_not_allowed', { v0 });
      return uiText('assign_refused_scheduled', { v0 });
    });
    if (refused.length > 3)
      lines.push(uiText('assign_refused_more', { v0: String(refused.length - 3) }));
    return lines.join(' ');
  };

  const handleToggle = (id: string, checked: boolean) => {
    if (isLockedForCaller(id)) return;
    setSelectedById((prev) => ({ ...prev, [id]: checked }));
  };

  const handleToggleMany = (ids: string[], checked: boolean) => {
    setSelectedById((prev) => {
      const next = { ...prev };
      ids.forEach((id) => {
        if (!isLockedForCaller(id)) next[id] = checked;
      });
      return next;
    });
  };

  const handleSave = async () => {
    if (!hasChanges) return;
    setIsSaving(true);
    try {
      const result = await saveAssignmentChanges(brandProfileId, change);
      // Drawing it again is not part of saving: a cache that does not clear expires within the hour.
      await refreshBrandIntegrationsAction(brandProfileId).catch(() => undefined);
      onOpenChange(false);
      router.refresh();
      await onSaved?.();
      if (result.refused.length > 0) {
        show({
          title: uiText('assign_refused_title'),
          description: refusalText(result.refused),
          variant: 'error',
        });
        return;
      }
      show({
        title: uiText('m_e97aa7e024'),
        description: uiText('m_ad382123ec', { v0: String(desiredAssetIds.length) }),
        variant: 'success',
      });
    } catch (error: unknown) {
      const message = getUiErrorMessage(error);
      show({ title: uiText('update_failed_e58282f'), description: message, variant: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  const isLoading = userAssetsQuery.isLoading;
  const stale = selectableAssetsData?.stale;
  const syncedAt = selectableAssetsData?.synced_at;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        {/* Transparent overlay: keeps the workspace visible behind the drawer
            (no dimming) while still closing on outside click / Escape. */}
        <DialogPrimitive.Backdrop className="fixed inset-0 z-40 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Popup className="fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col border-l bg-background shadow-2xl transition ease-out data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-200 data-[state=open]:duration-300 data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-md">
          <SheetHeader className="gap-2 border-b border-border/60 px-5 py-4">
            <SheetTitle>{uiText('assign_accounts_20552cb')}</SheetTitle>
            <SheetDescription>{uiText('m_4349f58fd5')}</SheetDescription>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground tabular-nums">
                  {desiredAssetIds.length}
                </span>
                {uiText('of_a4282e4')}
                <span className="tabular-nums">{totalSelectable}</span>
                {uiText('m_e034d90478')}
              </span>
              {syncedAt ? (
                <span className="text-2xs text-muted-foreground">
                  {uiText('m_1223507c7a')}
                  {formatDate(syncedAt)}
                </span>
              ) : null}
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={uiText('m_42a4bfa2c1')}
                aria-label={uiText('m_42a4bfa2c1')}
                className="pl-8"
              />
            </div>

            {stale ? (
              <Alert className="py-2">
                <TriangleAlert />
                <AlertDescription>{uiText('m_e7d6d3e4fd')}</AlertDescription>
              </Alert>
            ) : null}

            {isResyncing ? (
              <Alert className="py-2">
                <Spinner className="animate-spin" />
                <AlertDescription>{uiText('m_203e9def72')}</AlertDescription>
              </Alert>
            ) : resyncError ? (
              <Alert variant="destructive" className="py-2">
                <TriangleAlert />
                <AlertDescription>
                  {uiText('m_b2cba8732a')}
                  {resyncError}{' '}
                  <button
                    type="button"
                    className="font-medium underline underline-offset-2"
                    onClick={triggerResync}
                  >
                    {uiText('retry_942087c')}
                  </button>
                </AlertDescription>
              </Alert>
            ) : metaConnectedButNoAdAccounts ? (
              <Alert className="py-2">
                <TriangleAlert />
                <AlertDescription>
                  {uiText('m_49db7187fa')}{' '}
                  <button
                    type="button"
                    className="font-medium underline underline-offset-2"
                    onClick={triggerResync}
                  >
                    {uiText('m_d11f9ef6bf')}
                  </button>
                </AlertDescription>
              </Alert>
            ) : null}
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="px-4 py-4">
              {isLoading ? (
                <div className="space-y-3">
                  {[0, 1].map((group) => (
                    <div key={group} className="overflow-hidden rounded-lg border border-border/60">
                      <div className="flex items-center gap-3 px-3 py-2.5">
                        <Skeleton className="h-4 w-4 rounded" />
                        <Skeleton className="h-4 w-36" />
                      </div>
                      <div className="space-y-2 border-t border-border/60 p-2">
                        {[0, 1].map((row) => (
                          <div key={row} className="flex items-center gap-3">
                            <Skeleton className="h-4 w-4 rounded" />
                            <Skeleton className="h-7 w-7 rounded-md" />
                            <Skeleton className="h-4 w-40" />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : sections.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border/60 bg-muted/10 px-5 py-10 text-center">
                  <Plug className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden />
                  <p className="text-sm font-medium text-foreground">{uiText('m_a1da631862')}</p>
                  <p className="mx-auto mt-1 max-w-xs text-xs text-muted-foreground">
                    {uiText('m_416d7efb11')}
                  </p>
                </div>
              ) : (
                <AssignmentAccountList
                  sections={sections}
                  query={query}
                  selectedById={selectedById}
                  isSaving={isSaving}
                  isLocked={isLockedForCaller}
                  ownerCaption={ownerCaption}
                  onToggle={handleToggle}
                  onToggleMany={handleToggleMany}
                />
              )}
              {isLoading ? null : (
                <p className="mt-4 text-xs text-muted-foreground">
                  {uiText('accountNotListed')}{' '}
                  <Link
                    href="/settings/connections"
                    className="font-medium text-foreground underline underline-offset-2"
                  >
                    {uiText('connectAnotherLogin')}
                  </Link>
                </p>
              )}
            </div>
          </div>

          <SheetFooter className="flex-row justify-end gap-2 border-t border-border/60 px-5 py-4">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
              {uiText('cancel_19766ed')}
            </Button>
            <Button onClick={handleSave} disabled={isSaving || !hasChanges}>
              {isSaving ? (
                <>
                  <Spinner className="size-4 animate-spin" />
                  {uiText('m_369c534df3')}
                </>
              ) : (
                uiText('save_1509f56')
              )}
            </Button>
          </SheetFooter>

          <DialogPrimitive.Close className="ring-offset-background focus:ring-ring absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:outline-hidden focus:ring-2 focus:ring-offset-2 disabled:pointer-events-none">
            <X className="size-4" />
            <span className="sr-only">{uiText('close_7d9eb7a')}</span>
          </DialogPrimitive.Close>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
