'use client';

// What the node says out loud about the brand values an op resolved.
//
// `ActionNode` is one component for the whole catalog and carries no per-op branches; this is
// the one accessory it renders, and the decision about WHICH ops have something to say lives
// here rather than there. Today that is the burn-in alone: it is the only op whose output is a
// brand DECISION — a face and an ink — rather than a pixel transform, and the only one that can
// substitute a value. A substitute is fine; an unlabelled substitute is not, which is the whole
// reason this badge exists rather than the node quietly rendering a headline in a face nobody
// picked.

import type { ActionId } from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useBrandType } from '@/lib/brands/useBrandType.client';
import { useStudioStore } from '../../stores/useStudioStore';
import { describeHeadlineFaces, resolveHeadlineFaces } from '../../utils/actions/imageText';
import { NodeBadge } from '../NodeChrome';

function BurnInTypeBadge() {
  const translateUi = useUiTranslations('studio');

  const brandId = useStudioStore((state) => state.brandId);
  const { inputs, isLoading } = useBrandType(brandId);
  if (isLoading) return null;
  const faces = resolveHeadlineFaces(inputs);
  return (
    <NodeBadge title={describeHeadlineFaces(faces, translateUi)} data-type-source={faces.source}>
      {faces.family}
      {faces.source === 'fallback' ? translateUi('no_brand_face_bc9b6712') : ''}
    </NodeBadge>
  );
}

export function ActionBrandNote({ actionId }: { actionId: ActionId }) {
  return actionId === 'image.text' ? <BurnInTypeBadge /> : null;
}
