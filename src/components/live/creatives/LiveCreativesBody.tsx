'use client';

// The one mount point the module frame needs: which modules the creative canvas draws itself.
//   creative-wall (ready)   → CreativeWall: the whole wall, page by page, instead of the first page
//                             the stored media_grid holds
//   creative-life (ready)   → CreativeLifeList: the bars with the red zone's Action
//   any module missing for want of a plan (reasonCode needs_plan) → ModuleUpsell (F29)
// Everything else returns false from hasCreativesBody and the frame draws its archetype as before.

import type { LiveModule } from '@continuum/contracts';
import { CreativeLifeList } from './CreativeLifeList';
import { CreativeWall } from './CreativeWall';
import { ModuleUpsell } from './UpsellCard';

export function hasCreativesBody(module: LiveModule): boolean {
  if (module.envelope.status === 'missing' && module.envelope.reasonCode === 'needs_plan')
    return true;
  if (module.envelope.status !== 'ready') return false;
  return module.type === 'creative-wall' || module.type === 'creative-life';
}

export function LiveCreativesBody({ module, brandId }: { module: LiveModule; brandId: string }) {
  if (module.envelope.status === 'missing' && module.envelope.reasonCode === 'needs_plan')
    return <ModuleUpsell module={module} brandId={brandId} />;
  if (module.type === 'creative-wall') return <CreativeWall module={module} brandId={brandId} />;
  if (module.type === 'creative-life')
    return <CreativeLifeList module={module} brandId={brandId} />;
  return null;
}
