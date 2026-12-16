// Which modules the creative canvas draws itself (LiveCreativesBody), apart from the body so the
// module frame can ask without loading the wall, the life bars and the upsell.

import type { LiveModule } from '@continuum/contracts';

export function hasCreativesBody(module: LiveModule): boolean {
  if (module.envelope.status === 'missing' && module.envelope.reasonCode === 'needs_plan')
    return true;
  if (module.envelope.status !== 'ready') return false;
  return module.type === 'creative-wall' || module.type === 'creative-life';
}
