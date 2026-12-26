import { type CreativeCanvasResponse, creativeCanvasResponseSchema } from '@continuum/contracts';
import { z } from 'zod';
import type { StudioNode } from '@/StudioCanvas/types';

const handoff = creativeCanvasResponseSchema.extend({
  brandId: z.string().uuid(),
  token: z.string().uuid(),
  createdAt: z.number(),
  name: z.string().min(1).max(200),
  performance: z.string().max(450),
  kind: z.enum(['image', 'video']),
});
export type LiveAdBrief = z.infer<typeof handoff>;
const key = 'studio:live-ad';

// A tab-local, short-lived handoff. No campaign names, figures or signed media
// links in navigation history. The random token only points into this tab.
export function storeLiveAdBrief(
  brief: LiveAdBrief,
  storage: Pick<Storage, 'setItem'> = sessionStorage,
) {
  const parsed = handoff.parse(brief);
  storage.setItem(key, JSON.stringify(parsed));
  const params = new URLSearchParams({ liveAd: parsed.token });
  if (parsed.source) {
    params.set('roomId', parsed.source.roomId);
    params.set('focusNodeId', parsed.source.nodeId);
  }
  return `/ai-studio?${params.toString()}`;
}

export function readLiveAdBrief(
  brandId: string,
  token: string,
  storage?: Pick<Storage, 'getItem'>,
): LiveAdBrief | null {
  try {
    const result = handoff.parse(JSON.parse((storage ?? sessionStorage).getItem(key) ?? 'null'));
    const age = Date.now() - result.createdAt;
    return result.brandId === brandId && result.token === token && age >= 0 && age < 10 * 60_000
      ? result
      : null;
  } catch {
    return null;
  }
}

// This is a picker default only. The publisher still validates the account,
// expected creative, assets and role on preview and again at confirmation.
export function liveAdTargetFor(
  nodes: readonly StudioNode[],
): Partial<NonNullable<CreativeCanvasResponse['target']>> {
  const [first, ...rest] = nodes.map(
    (node) => creativeCanvasResponseSchema.shape.target.safeParse(node.data.liveAdTarget).data,
  );
  if (
    !first ||
    rest.some(
      (target) =>
        !target ||
        target.targetAdId !== first.targetAdId ||
        target.adAccountId !== first.adAccountId ||
        target.expectedCreativeId !== first.expectedCreativeId ||
        target.campaignId !== first.campaignId ||
        target.adsetId !== first.adsetId,
    )
  )
    return {};
  return first;
}
