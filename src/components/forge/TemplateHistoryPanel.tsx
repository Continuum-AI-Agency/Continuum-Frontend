'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations as useUiTranslations } from 'next-intl';
import { CoreHistory } from './history/core';
import { UpstreamInbox } from './history/inbox';
import { ProposalList } from './history/proposals';
import { forgeHistoryGraph } from './history/shared';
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
 * upstream inbox, the versions and their compare (with its stills), and proposals.
 */
export function TemplateHistoryPanel({ brandId, assetId }: { brandId: string; assetId: string }) {
  const translateUi = useUiTranslations('forge');
  const graph = useQuery(forgeHistoryGraph(brandId, assetId));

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
      <CoreHistory brandId={brandId} assetId={assetId} versions={graph.data?.versions} />
      <VisualCompare brandId={brandId} assetId={assetId} />
      <ProposalList brandId={brandId} assetId={assetId} ready={graph.isSuccess} />
    </div>
  );
}
