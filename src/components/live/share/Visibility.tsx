'use client';

// F40 — "Los mismos Canvases con permisos y nivel de detalle distintos: la vista cliente oculta
// costos internos, notas del equipo, la bandeja y las Actions. Cada Module y Canvas tiene un
// interruptor de visibilidad."
//
// ModuleVisibilitySwitch / CanvasVisibilitySwitch write the row's visibility (agency | client)
// through the Backend; ClientViewSwitch flips the page into the client view: only client-marked,
// client-safe modules, each at the client level (useClientViewModules filters them).

import {
  type LiveCanvas,
  type LiveModule,
  type LiveVisibility,
  liveClientVisible,
} from '@continuum/contracts';
import { Eye, EyeOff } from 'lucide-react';
import { type ReactNode, useId, useMemo } from 'react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToastContext } from '@/components/ui/ToastProvider';
import { cn } from '@/lib/utils';
import { useCanvasVisibility, useModuleVisibility } from './api';
import { useShareCopy } from './copy';
import { useExplainLevels } from './ExplainLevel';

const visibilityOf = (row: { visibility?: LiveVisibility }): LiveVisibility =>
  row.visibility ?? 'agency';

function VisibilityRow({
  checked,
  pending,
  label,
  onChange,
  testId,
  className,
}: {
  checked: boolean;
  pending: boolean;
  label: string;
  onChange: (checked: boolean) => void;
  testId: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      className={cn('flex items-center gap-2', className)}
      data-testid={testId}
      data-visibility={checked ? 'client' : 'agency'}
    >
      <Switch id={id} size="sm" checked={checked} disabled={pending} onCheckedChange={onChange} />
      <Label
        htmlFor={id}
        className="flex items-center gap-1 text-xs font-normal text-muted-foreground"
      >
        {checked ? (
          <Eye className="size-3.5" aria-hidden="true" />
        ) : (
          <EyeOff className="size-3.5" aria-hidden="true" />
        )}
        {label}
      </Label>
    </div>
  );
}

export function ModuleVisibilitySwitch({
  brandId,
  module,
  className,
}: {
  brandId: string;
  module: LiveModule;
  className?: string;
}) {
  const copy = useShareCopy();
  const toast = useToastContext();
  const mutation = useModuleVisibility(brandId);
  const checked = visibilityOf(module) === 'client';
  return (
    <VisibilityRow
      checked={checked}
      pending={mutation.isPending}
      label={checked ? copy.visibleToClient : copy.agencyOnly}
      testId="live-module-visibility"
      className={className}
      onChange={(next) =>
        mutation.mutate(
          { moduleId: module.id, visibility: next ? 'client' : 'agency' },
          { onError: () => toast?.show({ title: copy.visibilityFailed, variant: 'error' }) },
        )
      }
    />
  );
}

export function CanvasVisibilitySwitch({
  brandId,
  canvas,
  className,
}: {
  brandId: string;
  canvas: LiveCanvas;
  className?: string;
}) {
  const copy = useShareCopy();
  const toast = useToastContext();
  const mutation = useCanvasVisibility(brandId);
  const checked = visibilityOf(canvas) === 'client';
  return (
    <VisibilityRow
      checked={checked}
      pending={mutation.isPending}
      label={copy.canvasVisibleToClient}
      testId="live-canvas-visibility"
      className={className}
      onChange={(next) =>
        mutation.mutate(
          { canvasId: canvas.id, visibility: next ? 'client' : 'agency' },
          { onError: () => toast?.show({ title: copy.visibilityFailed, variant: 'error' }) },
        )
      }
    />
  );
}

/** The page-wide agency / client view switch (needs ExplainLevelProvider above it). */
export function ClientViewSwitch({ className }: { className?: string }) {
  const copy = useShareCopy();
  const { clientView, setClientView } = useExplainLevels();
  return (
    <VisibilityRow
      checked={clientView}
      pending={false}
      label={clientView ? copy.clientView : copy.agencyView}
      testId="live-client-view"
      className={className}
      onChange={setClientView}
    />
  );
}

/** The modules a page draws: all of them in the agency view, the client-safe ones in the client view. */
export function useClientViewModules<T extends LiveModule>(modules: readonly T[]): T[] {
  const { clientView } = useExplainLevels();
  return useMemo(
    () => (clientView ? liveClientVisible(modules) : [...modules]),
    [clientView, modules],
  );
}

/**
 * Draws its children in the agency view only. The client view (F40) hides what is the team's: the
 * inbox and its Actions, the chat, the canvas rail, Sessions, the team's tools and notes.
 */
export function AgencyOnly({
  children,
  keepMounted = false,
}: {
  children: ReactNode;
  /** Hide instead of unmount, so what the children hold (a chat's conversation) survives the switch. */
  keepMounted?: boolean;
}) {
  const { clientView } = useExplainLevels();
  if (!keepMounted) return clientView ? null : children;
  return (
    <div
      className={clientView ? 'hidden' : 'contents'}
      hidden={clientView}
      data-testid="live-agency-only"
      data-client-view={clientView ? 'true' : undefined}
    >
      {children}
    </div>
  );
}
