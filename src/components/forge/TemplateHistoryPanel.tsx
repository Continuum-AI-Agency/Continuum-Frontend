'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { BlameView } from './history/blame';
import { BranchList, type HistoryView, reachable } from './history/branches';
import { CommentList } from './history/comments';
import { CoreHistory } from './history/core';
import { ForkPanel } from './history/fork';
import { UpstreamInbox } from './history/inbox';
import { HistoryOps } from './history/ops';
import { ProposalList } from './history/proposals';
import { ProtectionPanel } from './history/protection';
import { REFUSALS, Refusal } from './history/refusals';
import { ReleaseList } from './history/release';
import { forgeHistoryGraph, refusalCode, SETTLED_NO } from './history/shared';
import { VisualCompare } from './history/visual';

export { ConflictPicker } from './history/merge-revert';
export {
  type ForgeConflict,
  type ForgeGraphVersion,
  type ForgeProposal,
  type ForgeResolution,
  forgeHistoryGraph,
} from './history/shared';

/**
 * A template's history as forge-store keeps it, one region per operation family (history/): the
 * upstream inbox, fork and upstream (fetch, pull, policy), the branches (whose pick the versions
 * follow), the versions and their compare (with its stills), releases, the operations that move or
 * find work (cherry-pick, put aside, the ref log with undo, search), who changed what (and what broke
 * a check), comments, proposals, and protection.
 */
export function TemplateHistoryPanel({ brandId, assetId }: { brandId: string; assetId: string }) {
  const translateUi = useUiTranslations('forge');
  const graph = useQuery(forgeHistoryGraph(brandId, assetId));
  const [view, setView] = useState<HistoryView | null>(null);
  const proposals = useRef<HTMLDivElement>(null);
  const versions = graph.data?.versions;
  const viewed = view && versions ? reachable(versions, view.head) : null;

  // A refusal the graph read can get past (busy, access) says so; anything else means no history here.
  const graphCode = graph.error ? refusalCode(graph.error) : null;
  if (graph.error && graphCode && graphCode in REFUSALS && !SETTLED_NO.has(graphCode)) {
    return (
      <Refusal
        scope={{ brandId, assetId }}
        error={graph.error}
        onRefresh={() => graph.refetch()}
        onRetry={() => graph.refetch()}
      />
    );
  }
  if (graph.error) {
    return (
      <p className="text-muted-foreground text-sm">
        {translateUi('version_history_for_this_template_i_36d456a3')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <UpstreamInbox brandId={brandId} assetId={assetId} ready={graph.isSuccess} />
      <ForkPanel brandId={brandId} assetId={assetId} ready={graph.isSuccess} />
      <BranchList
        brandId={brandId}
        assetId={assetId}
        ready={graph.isSuccess}
        versions={versions ?? []}
        view={view}
        onView={setView}
      />
      <CoreHistory
        brandId={brandId}
        assetId={assetId}
        versions={viewed ? versions?.filter((v) => viewed.has(v.id)) : versions}
      />
      <ReleaseList
        brandId={brandId}
        assetId={assetId}
        ready={graph.isSuccess}
        versions={versions ?? []}
      />
      <VisualCompare brandId={brandId} assetId={assetId} />
      <HistoryOps
        brandId={brandId}
        assetId={assetId}
        ready={graph.isSuccess}
        versions={versions ?? []}
      />
      <BlameView
        brandId={brandId}
        assetId={assetId}
        ready={graph.isSuccess}
        versions={versions ?? []}
      />
      <CommentList
        brandId={brandId}
        assetId={assetId}
        ready={graph.isSuccess}
        versions={versions ?? []}
      />
      {/* A change to a protected version goes through a proposal: Propose instead lands here. */}
      <div ref={proposals} tabIndex={-1}>
        <ProposalList brandId={brandId} assetId={assetId} ready={graph.isSuccess} />
      </div>
      <ProtectionPanel
        brandId={brandId}
        assetId={assetId}
        ready={graph.isSuccess}
        onPropose={() => {
          proposals.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
          proposals.current?.focus();
        }}
      />
    </div>
  );
}
