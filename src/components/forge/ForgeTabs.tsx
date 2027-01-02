'use client';

import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useTranslations as useUiTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';
import { ForgeWorkbench } from '@/components/forge/ForgeWorkbench';
import { MetaWritesSwitch } from '@/components/forge/MetaWritesSwitch';
import {
  PendingApprovals,
  useRenderApprovals,
  waitingCount,
} from '@/components/forge/PendingApprovals';
import { templateListQuery } from '@/components/forge/queryKeys';
import type { ForgeRenderIntent, ForgeTemplateIntent } from '@/components/forge/RenderRequestsGrid';
import { confirmForgeExit } from '@/components/forge/useForgeExitGuard';
import { PageTopBar } from '@/components/navigation/PageTopBar';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { intentProps } from '@/lib/intent';

// Each tab's grid downloads on first visit, warmed when a pointer or focus lands on its tab.
const loadRenderGrid = () => import('@/components/forge/RenderRequestsGrid');
const loadJobsGrid = () => import('@/components/forge/RenderJobsGrid');
const RenderRequestsGrid = dynamic(() =>
  loadRenderGrid().then((module) => module.RenderRequestsGrid),
);
const RenderJobsGrid = dynamic(() => loadJobsGrid().then((module) => module.RenderJobsGrid));

// The three things a person does on Forge, as three tabs: make a template, set up renders
// against a published one, and watch them come back. A render request is against a PUBLISHED
// template — including ones that never came through the Library — so the grids do not live
// inside the workbench's "selected upload" branch, and a spreadsheet wants the full width.
//
// Approvals are the ledger's: a finished render waits there for a person before it becomes an ad.
// The ledger tab carries the waiting count, so nothing waits unseen from the Templates tab.
//
// One bar (owner, 2027-01-01): the three tabs and the brand's Meta switch sit in the app header
// (PageTopBar), not in a strip under the page's title; the panels stay here.

type ForgeTab = 'templates' | 'render' | 'renders';

// `min-w-0` down the chain: a flex child's minimum width is its content's, so without it one wide
// row (a long file name, a wide grid) widens the whole page instead of scrolling inside its panel.
const PANEL = 'min-h-0 min-w-0 overflow-y-auto overscroll-contain pt-2';

export function ForgeTabs({
  brandId,
  brandName,
  metaWritesAllowed,
  metaWritesEditable,
}: {
  brandId: string;
  brandName?: string;
  /** The brand's arming switch for real Meta writes, read by the page beside its control. */
  metaWritesAllowed?: boolean;
  /** Whether this member may flip that switch (owner or admin); without it, no switch shows. */
  metaWritesEditable?: boolean;
}) {
  const translateUi = useUiTranslations('forge');

  const [tab, setTab] = useState<ForgeTab>('templates');
  const [visited, setVisited] = useState<ReadonlySet<ForgeTab>>(() => new Set(['templates']));
  // The Render picker's list is the slowest read on the page; start it now, not on first visit.
  const queryClient = useQueryClient();
  useEffect(() => {
    void queryClient.prefetchQuery(templateListQuery(brandId));
  }, [brandId, queryClient]);
  const activate = (next: ForgeTab, after?: () => void) => {
    void confirmForgeExit().then((allowed) => {
      if (!allowed) return;
      setVisited((current) => (current.has(next) ? current : new Set(current).add(next)));
      setTab(next);
      after?.();
    });
  };
  // The last "open this in Render" from anywhere on the page, until the grid takes it. Dropped
  // once taken: an intent kept around would replace whatever the person moved on to.
  const [renderIntent, setRenderIntent] = useState<ForgeRenderIntent | undefined>(undefined);
  const openRender = (intent: ForgeRenderIntent) => {
    activate('render', () => setRenderIntent(intent));
  };
  // The way back: a template opened from the Render tab, held until the workbench takes it.
  const [templateIntent, setTemplateIntent] = useState<ForgeTemplateIntent | undefined>(undefined);
  const openTemplate = (intent: ForgeTemplateIntent) => {
    activate('templates', () => setTemplateIntent(intent));
  };
  // The approval notification links to `/forge#approvals`. A hash never reaches the server, so the
  // ledger opens after mount.
  useEffect(() => {
    if (window.location.hash !== '#approvals') return;
    setVisited((current) => new Set(current).add('renders'));
    setTab('renders');
  }, []);
  const approvalQuery = useRenderApprovals(brandId);
  const waiting = waitingCount(approvalQuery.data);
  const approvalCountUnavailable = approvalQuery.isError && waiting === undefined;
  const approvalStatus =
    approvalQuery.data === undefined
      ? approvalQuery.isError
        ? 'unavailable'
        : 'checking'
      : approvalQuery.isError
        ? 'stale'
        : null;
  let ledgerBadge: ReactNode = null;
  if (approvalCountUnavailable)
    ledgerBadge = (
      <Badge
        variant="warning"
        className="ml-1.5"
        title={translateUi('approval_count_unavailable_7836cd6e')}
      >
        {' '}
        {translateUi('approval_count_unavailable_7836cd6e')}
      </Badge>
    );
  else if (waiting)
    ledgerBadge = (
      <Badge variant="warning" className="ml-1.5 tabular-nums">
        {waiting}
        <span className="sr-only"> {translateUi('waiting_for_approval_fbb059ed')}</span>
      </Badge>
    );
  const ledgerStatus =
    approvalStatus === 'unavailable' ? (
      <Badge
        variant="destructive"
        className="ml-1.5"
        title={translateUi('approval_count_unavailable_open_the_88de0461')}
      >
        ?<span className="sr-only"> {translateUi('approval_count_unavailable_7836cd6e')}</span>
      </Badge>
    ) : approvalStatus === 'checking' ? (
      <Badge
        variant="muted"
        className="ml-1.5"
        title={translateUi('checking_approval_count_3a1e2271')}
      >
        …<span className="sr-only"> {translateUi('checking_approval_count_3a1e2271')}</span>
      </Badge>
    ) : approvalStatus === 'stale' ? (
      <span
        className="ml-1.5 text-xs text-muted-foreground"
        title={translateUi('approval_count_may_be_stale_894f8955')}
      >
        {' '}
        {translateUi('stale_a03f2386')}
      </span>
    ) : null;
  const metaSwitch = (variant: 'bar' | 'phone') =>
    metaWritesEditable === undefined ? null : (
      <MetaWritesSwitch
        brandId={brandId}
        allowed={metaWritesAllowed === true}
        canEdit={metaWritesEditable}
        variant={variant}
      />
    );

  return (
    // Bounded by the page: each panel scrolls on its own under the app header's one bar.
    <Tabs
      value={tab}
      onValueChange={(next) => activate(next as ForgeTab)}
      className="min-h-0 min-w-0 flex-1"
    >
      <PageTopBar
        semantics="tabs"
        label={translateUi('forge_8899ecd1')}
        testIdPrefix="forge"
        sections={[
          { view: 'templates', label: translateUi('templates_56b564b7') },
          {
            view: 'render',
            label: translateUi('render_6d89eb7d'),
            buttonProps: intentProps(loadRenderGrid),
          },
          {
            view: 'renders',
            label: translateUi('render_ledger_8068f2c7'),
            buttonProps: intentProps(loadJobsGrid),
            badge:
              ledgerBadge || ledgerStatus ? (
                <>
                  {ledgerBadge}
                  {ledgerStatus}
                </>
              ) : undefined,
          },
        ]}
        active={tab}
        onSelect={(next) => activate(next)}
        tools={metaSwitch('bar')}
        phoneTools={metaSwitch('phone')}
      />
      <TabsContent value="templates" className={PANEL}>
        <ForgeWorkbench
          key={brandId}
          brandId={brandId}
          brandName={brandName}
          onOpenRender={openRender}
          templateIntent={templateIntent}
          onTemplateIntentConsumed={() => setTemplateIntent(undefined)}
        />
      </TabsContent>
      {/* Kept mounted: unsaved rows live in the grid, and a tab round trip must not reload them. */}
      {visited.has('render') ? (
        <TabsContent value="render" keepMounted className={PANEL}>
          <RenderRequestsGrid
            key={brandId}
            brandId={brandId}
            metaWritesAllowed={metaWritesAllowed}
            active={tab === 'render'}
            intent={renderIntent}
            onIntentConsumed={() => setRenderIntent(undefined)}
            onFired={() => activate('renders')}
            onOpenTemplate={openTemplate}
          />
        </TabsContent>
      ) : null}
      {visited.has('renders') ? (
        <TabsContent value="renders" className={PANEL}>
          <div key={brandId} className="flex min-w-0 flex-col gap-4">
            <PendingApprovals brandId={brandId} />
            <RenderJobsGrid brandId={brandId} active={tab === 'renders'} />
          </div>
        </TabsContent>
      ) : null}
    </Tabs>
  );
}
