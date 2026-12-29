'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { BlameView } from './history/blame';
import { BranchList, type HistoryView, reachable } from './history/branches';
import { CommentList } from './history/comments';
import { CoreHistory } from './history/core';
import { useForgeEvents } from './history/events';
import { HistoryFold } from './history/fold';
import { ForkPanel } from './history/fork';
import { UpstreamInbox } from './history/inbox';
import { HistoryOps } from './history/ops';
import { ProposalList } from './history/proposals';
import { ProtectionPanel } from './history/protection';
import { ReleaseList } from './history/release';
import { type ForgeGraphVersion, forgeHistoryGraph, HistoryAccessContext } from './history/shared';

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
 *
 * The tab reads the graph alone on open; each region is a fold that reads only once opened
 * (history/fold.tsx). The upstream banner is the one region that shows unasked, and only a fork has
 * one: its graph carries the copies of its parent's refs (`upstream.*`), so a template without them
 * is never asked for an upstream it does not have. While the tab is open, every region refreshes from
 * forge-store's events (history/events.ts).
 */
export function TemplateHistoryPanel({ brandId, assetId }: { brandId: string; assetId: string }) {
  const translateUi = useUiTranslations('forge');
  const graph = useQuery(forgeHistoryGraph(brandId, assetId));
  useForgeEvents({ brandId, assetId }, graph.isSuccess);
  const [view, setView] = useState<HistoryView | null>(null);
  const [proposalsOpen, setProposalsOpen] = useState(false);
  const proposals = useRef<HTMLDivElement>(null);
  const versions = graph.data?.versions;
  const viewed = view && versions ? reachable(versions, view.head) : null;
  const ready = graph.isSuccess;
  const fork = ready && isFork(versions ?? []);

  if (graph.error) {
    return (
      <p className="text-muted-foreground text-sm">
        {translateUi('version_history_for_this_template_i_36d456a3')}
      </p>
    );
  }
  // Until the graph names the role (or when the Backend does not), every control stays in place and
  // the Backend decides on the write.
  const role = graph.data?.access;
  const access = role ?? 'owner';
  return (
    <HistoryAccessContext.Provider value={access}>
      <div className="flex flex-col gap-4">
        {role && (
          <p className="text-muted-foreground text-sm">
            {translateUi('templateAccess', { access: role })}
          </p>
        )}
        {['owner', 'admin', 'editor'].includes(access) && (
          <>
            <UpstreamInbox brandId={brandId} assetId={assetId} ready={fork} />
            <HistoryFold label={translateUi('fork_and_upstream_dc4d856a')}>
              <ForkPanel
                brandId={brandId}
                assetId={assetId}
                ready={fork}
                versions={versions ?? []}
              />
            </HistoryFold>
          </>
        )}
        <HistoryFold label={translateUi('branches_2eee037c')}>
          <BranchList
            brandId={brandId}
            assetId={assetId}
            ready={ready}
            versions={versions ?? []}
            view={view}
            onView={setView}
          />
        </HistoryFold>
        <HistoryFold label={translateUi('versions_f89ea270')}>
          <CoreHistory
            brandId={brandId}
            assetId={assetId}
            versions={viewed ? versions?.filter((v) => viewed.has(v.id)) : versions}
          />
        </HistoryFold>
        <HistoryFold label={translateUi('releases_1a6f7cae')}>
          <ReleaseList
            brandId={brandId}
            assetId={assetId}
            ready={ready}
            versions={versions ?? []}
          />
        </HistoryFold>
        <HistoryOps brandId={brandId} assetId={assetId} ready={ready} versions={versions ?? []} />
        <HistoryFold label={translateUi('who_changed_what_92f4a9cd')}>
          <BlameView brandId={brandId} assetId={assetId} ready={ready} versions={versions ?? []} />
        </HistoryFold>
        <HistoryFold label={translateUi('comments_355f79f2')}>
          <CommentList
            brandId={brandId}
            assetId={assetId}
            ready={ready}
            versions={versions ?? []}
          />
        </HistoryFold>
        {/* A change to a protected version goes through a proposal: Propose instead lands here. */}
        <div ref={proposals} tabIndex={-1}>
          <HistoryFold
            label={translateUi('proposals_834cfc1e')}
            open={proposalsOpen}
            onOpenChange={setProposalsOpen}
          >
            <ProposalList
              brandId={brandId}
              assetId={assetId}
              ready={ready}
              versions={versions ?? []}
            />
          </HistoryFold>
        </div>
        <HistoryFold label={translateUi('protection_0e97ad02')}>
          <ProtectionPanel
            brandId={brandId}
            assetId={assetId}
            ready={ready}
            onPropose={() => {
              setProposalsOpen(true);
              proposals.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
              proposals.current?.focus();
            }}
          />
        </HistoryFold>
      </div>
    </HistoryAccessContext.Provider>
  );
}

/** A fork's graph holds its parent's refs as `upstream.<ref>`; no other template has them. */
const isFork = (versions: ForgeGraphVersion[]) =>
  versions.some((v) => v.refs.some((ref) => ref.startsWith(UPSTREAM_PREFIX)));
const UPSTREAM_PREFIX = 'upstream.';
