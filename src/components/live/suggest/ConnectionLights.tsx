'use client';

// F34 — each integration as a green, yellow or red light, with a one-click reconnect. The trigger
// summarises (a row of dots, how many need a look); the popover lists every platform with its
// state. Green is connected, yellow is a linked platform whose token expired, red is not linked.
// The lights are integration_health_check's statuses, nothing re-derived on the page.

import type { LiveConnectionColor, LiveConnectionLight } from '@continuum/contracts';
import { Plug } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useConnectionHealth } from './api';
import { useSuggestCopy, useSuggestLocale } from './copy';

/** Where a platform is linked and relinked. */
export const INTEGRATIONS_HREF = '/settings?section=integrations';

const DOT: Record<LiveConnectionColor, string> = {
  green: 'bg-success',
  yellow: 'bg-warning',
  red: 'bg-destructive',
};

/** Worst first, so the trigger reads the same as the list. */
const order: Record<LiveConnectionColor, number> = { red: 2, yellow: 1, green: 0 };

export function LightDot({ color, className }: { color: LiveConnectionColor; className?: string }) {
  return (
    <span
      className={cn('inline-block size-2 shrink-0 rounded-full', DOT[color], className)}
      data-color={color}
      aria-hidden="true"
    />
  );
}

export type ConnectionLightsProps = {
  brandId: string;
  /** Called instead of linking to the integrations settings, e.g. to open the connect module. */
  onReconnect?: (light: LiveConnectionLight) => void;
  className?: string;
};

export function ConnectionLights({ brandId, onReconnect, className }: ConnectionLightsProps) {
  const copy = useSuggestCopy();
  const locale = useSuggestLocale();
  const health = useConnectionHealth(brandId);

  if (health.isError) return null;
  if (health.isPending) {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled
        className={className}
        data-testid="connection-lights"
        data-state="loading"
      >
        <Plug className="size-4" aria-hidden="true" />
        <span>{copy.lightsLoading}</span>
      </Button>
    );
  }

  const { lights } = health.data;
  const attention = lights.filter((light) => light.color !== 'green');
  const connected = lights.length - attention.length;
  const worst = lights.reduce<LiveConnectionColor>(
    (acc, light) => (order[light.color] > order[acc] ? light.color : acc),
    'green',
  );

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            size="sm"
            variant="outline"
            className={className}
            aria-label={copy.lightsAria(connected, attention.length)}
            data-testid="connection-lights"
            data-state="ready"
            data-worst={worst}
          />
        }
      >
        <LightDot color={worst} />
        <span>{copy.lightsTitle}</span>
        <span className="tabular-nums text-muted-foreground">
          {attention.length === 0 ? connected : `${connected}/${lights.length}`}
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-2" data-testid="connection-lights-list">
        <ConnectionLightsList lights={lights} {...(onReconnect ? { onReconnect } : {})} />
      </PopoverContent>
    </Popover>
  );
}

/** Every platform's light, worst first, with its reconnect: the popover's list, and the Live
 *  header's "Conexiones" dialog. */
export function ConnectionLightsList({
  lights,
  onReconnect,
}: {
  lights: readonly LiveConnectionLight[];
  onReconnect?: (light: LiveConnectionLight) => void;
}) {
  const copy = useSuggestCopy();
  const locale = useSuggestLocale();
  const attention = lights.filter((light) => light.color !== 'green');
  return (
    <>
      <p className="px-2 pb-1 pt-0.5 text-xs text-muted-foreground">
        {attention.length === 0 ? copy.lightsAllGood : copy.lightsAttention(attention.length)}
      </p>
      <ul>
        {[...lights]
          .sort((a, b) => order[b.color] - order[a.color])
          .map((light) => (
            <li
              key={light.platform}
              className="flex items-center gap-2.5 rounded-md px-2 py-1.5"
              data-testid="connection-light"
              data-platform={light.platform}
              data-status={light.status}
              data-color={light.color}
            >
              <LightDot color={light.color} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-foreground">
                  {light.label[locale]}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {copy.status[light.status]}
                </span>
              </span>
              {light.reconnect ? (
                onReconnect ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onReconnect(light)}
                    data-testid="connection-reconnect"
                  >
                    {light.status === 'token_expired' ? copy.reconnect : copy.connect}
                  </Button>
                ) : (
                  <Link
                    href={INTEGRATIONS_HREF}
                    className={buttonVariants({ size: 'sm', variant: 'outline' })}
                    data-testid="connection-reconnect"
                  >
                    {light.status === 'token_expired' ? copy.reconnect : copy.connect}
                  </Link>
                )
              ) : null}
            </li>
          ))}
      </ul>
    </>
  );
}
