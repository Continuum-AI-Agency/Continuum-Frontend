'use client';

// F34 — on a module whose source is not connected, the reason and the way back, where the figure
// would be: one short line ("Meta: conexión vencida") and its action; the full sentence is the
// tooltip. Reads the same health answer as the lights (one request, shared by the query cache).

import { Plug } from '@/components/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useOptionalLiveContext } from '../shell/LiveContext';
import { useConnectionHealth } from './api';
import { INTEGRATIONS_HREF } from './ConnectionLights';
import { useSuggestCopy, useSuggestLocale } from './copy';

export type ModuleConnectionNoticeProps = {
  brandId: string;
  /** The module the notice would sit on; only its id is read. */
  module: { id: string };
  onReconnect?: (platform: string) => void;
  className?: string;
};

export function ModuleConnectionNotice({
  brandId,
  module,
  onReconnect,
  className,
}: ModuleConnectionNoticeProps) {
  const copy = useSuggestCopy();
  const locale = useSuggestLocale();
  // A frame drawn outside the Live page (offline, e.g. Jaina's page) reads nothing on its own; it
  // shows a notice only when the page already holds the health answer.
  const offline = useOptionalLiveContext()?.offline === true;
  const health = useConnectionHealth(brandId, !offline);
  const affected = health.data?.affectedModules.find((entry) => entry.moduleId === module.id);
  if (!health.data || !affected) return null;
  const light = health.data.lights.find((entry) => entry.platform === affected.platform);
  const platform = light?.label[locale] ?? affected.platform;
  const expired = affected.status === 'token_expired';
  const action = expired ? copy.reconnect : copy.connect;

  return (
    <div
      className={cn(
        'flex min-w-0 items-center gap-1.5 rounded-md border border-warning/30 bg-warning/5 py-0.5 pr-0.5 pl-2 text-xs',
        className,
      )}
      role="status"
      data-testid="module-connection-notice"
      data-platform={affected.platform}
      data-status={affected.status}
      title={expired ? copy.noticeExpired(platform) : copy.noticeDisconnected(platform)}
    >
      <Plug className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-foreground/90">
        {expired ? copy.noticeExpiredShort(platform) : copy.noticeDisconnectedShort(platform)}
      </span>
      {onReconnect ? (
        <Button
          size="xs"
          variant="ghost"
          className="shrink-0"
          onClick={() => onReconnect(affected.platform)}
        >
          {action}
        </Button>
      ) : (
        <Link
          href={INTEGRATIONS_HREF}
          className={cn(buttonVariants({ size: 'xs', variant: 'ghost' }), 'shrink-0')}
        >
          {action}
        </Link>
      )}
    </div>
  );
}
