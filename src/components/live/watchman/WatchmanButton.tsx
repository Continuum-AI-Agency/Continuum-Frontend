'use client';

// The Watchman button in the Live header (eye icon): how many paid rules are active, and a dot
// when one fired in the last day. Pressing it opens Watchman's settings overlay. When Live is not
// enabled for the brand the reads answer 403 and the button shows no count.

import { EyeIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useWatchAlerts, useWatchRules } from './api';
import { useWatchmanCopy } from './copy';
import { recentAlertCount } from './format';
import { WatchmanOverlay } from './WatchmanOverlay';

export function WatchmanButton({ brandId }: { brandId: string }) {
  const copy = useWatchmanCopy();
  const [open, setOpen] = useState(false);
  const rules = useWatchRules(brandId, open);
  const alerts = useWatchAlerts(brandId, open);
  const active = rules.data?.rules.filter((rule) => rule.enabled).length ?? null;
  const recent = alerts.data ? recentAlertCount(alerts.data.alerts) : 0;

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        aria-label={copy.buttonAria(active ?? 0, recent)}
        data-testid="watchman-button"
        data-rules={active ?? undefined}
        data-recent-alerts={recent}
      >
        <span className="relative inline-flex">
          <EyeIcon className="size-4" />
          {recent > 0 ? (
            <span
              className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-destructive"
              aria-hidden="true"
            />
          ) : null}
        </span>
        <span>{copy.button}</span>
        {active !== null ? (
          <span className="tabular-nums text-muted-foreground">{active}</span>
        ) : null}
      </Button>
      <WatchmanOverlay brandId={brandId} open={open} onOpenChange={setOpen} />
    </>
  );
}
