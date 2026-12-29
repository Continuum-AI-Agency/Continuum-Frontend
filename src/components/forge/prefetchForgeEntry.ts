import type { QueryClient } from '@tanstack/react-query';
import {
  revisionVariantsQuery,
  templateSourcesQuery,
  templateVariantsQuery,
  variantDefaultsQuery,
  workspaceTemplatesQuery,
} from './queryKeys';

/** Forge's route loader, run from the sidebar on intent: every read the Templates tab waits on
 * before its skeleton goes, and the page's own code, which otherwise downloads only after the
 * server answers the navigation. The Render picker's list stays with ForgeTabs: nothing on the
 * first screen shows it. Kept out of queryKeys: other screens import the keys, and this import
 * brought all of Forge's text with them. */
export function prefetchForgeEntry(queryClient: QueryClient, brandId: string) {
  return Promise.all([
    import('@/components/forge/ForgeTabs'),
    queryClient.prefetchQuery(templateSourcesQuery(brandId)),
    queryClient.prefetchQuery(workspaceTemplatesQuery(brandId)),
    queryClient.prefetchQuery(revisionVariantsQuery(brandId)),
    queryClient.prefetchQuery(templateVariantsQuery(brandId)),
    queryClient.prefetchQuery(variantDefaultsQuery(brandId)),
  ]);
}
