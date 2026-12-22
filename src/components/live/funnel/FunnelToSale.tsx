'use client';

// <FunnelToSale module> — the funnel-to-sale module (F37) drawn with the V1 funnel renderer, plus
// the offer when the sales are missing: the Backend ends the funnel where the data ends and says so
// (`envelope.reason`); <FunnelSalesOffer> shows that sentence and opens <OfflineSalesUpload>.
// The integrator mounts <FunnelSalesOffer> under the body of any `funnel-to-sale` module in
// LiveModuleFrame; <FunnelToSale> is the standalone pair.

import { LIVE_FUNNEL_TO_SALE_TYPE, type LiveModule } from '@continuum/contracts';
import { useState } from 'react';
import { ArchetypeBody } from '@/components/live/archetypes/ArchetypeBody';
import { Button } from '@/components/ui/button';
import { useFunnelCopy } from './copy';
import { OfflineSalesUpload } from './OfflineSalesUpload';

/** True when a funnel-to-sale module stopped before the sale. */
export function salesMissing(module: Pick<LiveModule, 'type' | 'envelope'>): boolean {
  if (module.type !== LIVE_FUNNEL_TO_SALE_TYPE || module.envelope.status !== 'ready') return false;
  const stages =
    (module.envelope.data as { stages?: Array<{ key: string }> } | undefined)?.stages ?? [];
  return !stages.some((stage) => stage.key === 'sales');
}

export function FunnelSalesOffer({ brandId, module }: { brandId: string; module: LiveModule }) {
  const copy = useFunnelCopy();
  const [open, setOpen] = useState(false);
  if (!salesMissing(module)) return null;
  return (
    <div
      className="mt-3 flex flex-col gap-2 rounded-md border border-dashed border-border px-3 py-2.5"
      data-testid="funnel-sales-offer"
    >
      <p className="text-xs font-medium text-foreground">{copy.offerTitle}</p>
      {module.envelope.reason ? (
        <p className="text-xs text-muted-foreground">{module.envelope.reason}</p>
      ) : null}
      {open ? (
        <OfflineSalesUpload brandId={brandId} onUploaded={() => setOpen(false)} />
      ) : (
        <Button size="sm" variant="outline" className="self-start" onClick={() => setOpen(true)}>
          {copy.offerButton}
        </Button>
      )}
    </div>
  );
}

export function FunnelToSale({ brandId, module }: { brandId: string; module: LiveModule }) {
  return (
    <div className="flex min-w-0 flex-col" data-testid="funnel-to-sale">
      <ArchetypeBody module={module} view="data" />
      <FunnelSalesOffer brandId={brandId} module={module} />
    </div>
  );
}
