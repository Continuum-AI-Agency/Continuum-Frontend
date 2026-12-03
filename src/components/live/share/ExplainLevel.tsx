'use client';

// F11 — "Un control por Module que alterna entre vista experto y vista cliente: la vista cliente
// reescribe títulos y la frase de lectura sin jerga y oculta métricas técnicas (frecuencia, CPM)."
//
// The rewrite is the contracts' client copy (catalog/client-copy.ts), the same one the Backend
// freezes client snapshots with, so the toggle is instant (no request) and the client reads the
// same words in the app and in the link. The level is per module, held for the page; the canvas's
// "client view" (F40) sets every module to `client` at once.

import {
  type LiveExplained,
  type LiveExplainLevel,
  type LiveModule,
  liveExplainModule,
} from '@continuum/contracts';
import { EyeOff } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { ArchetypeBody } from '@/components/live/archetypes';
import type { ArchetypeSize } from '@/components/live/archetypes/types';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { useShareCopy, useShareLocale } from './copy';

type ExplainLevelValue = {
  levelOf: (moduleId: string) => LiveExplainLevel;
  setLevel: (moduleId: string, level: LiveExplainLevel) => void;
  /** The canvas-wide client view (F40): every module at the client level, agency-only ones out. */
  clientView: boolean;
  setClientView: (on: boolean) => void;
};

const ExplainLevelContext = createContext<ExplainLevelValue | null>(null);

export function ExplainLevelProvider({
  children,
  initialClientView = false,
}: {
  children: ReactNode;
  initialClientView?: boolean;
}) {
  const [levels, setLevels] = useState<ReadonlyMap<string, LiveExplainLevel>>(() => new Map());
  const [clientView, setClientView] = useState(initialClientView);
  const setLevel = useCallback((moduleId: string, level: LiveExplainLevel) => {
    setLevels((current) => new Map(current).set(moduleId, level));
  }, []);
  const value = useMemo<ExplainLevelValue>(
    () => ({
      levelOf: (moduleId) => (clientView ? 'client' : (levels.get(moduleId) ?? 'expert')),
      setLevel,
      clientView,
      setClientView,
    }),
    [levels, clientView, setLevel],
  );
  return <ExplainLevelContext.Provider value={value}>{children}</ExplainLevelContext.Provider>;
}

const STANDALONE: ExplainLevelValue = {
  levelOf: () => 'expert',
  setLevel: () => undefined,
  clientView: false,
  setClientView: () => undefined,
};

export function useExplainLevels(): ExplainLevelValue {
  return useContext(ExplainLevelContext) ?? STANDALONE;
}

/** The module as it reads at its current level, and the control that changes it. */
export function useModuleExplain(module: LiveModule): {
  level: LiveExplainLevel;
  setLevel: (level: LiveExplainLevel) => void;
  explained: LiveExplained;
} {
  const levels = useExplainLevels();
  const locale = useShareLocale();
  const level = levels.levelOf(module.id);
  const explained = useMemo(
    () => liveExplainModule(module, level, locale),
    [module, level, locale],
  );
  return { level, setLevel: (next) => levels.setLevel(module.id, next), explained };
}

/** The per-module expert / client switch (F11). */
export function ExplainToggle({ module, className }: { module: LiveModule; className?: string }) {
  const copy = useShareCopy();
  const { level, setLevel } = useModuleExplain(module);
  const { clientView } = useExplainLevels();
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      aria-label={copy.explainLabel}
      value={level}
      onValueChange={(value) => {
        const next: string = value;
        if (next === 'expert' || next === 'client') setLevel(next);
      }}
      className={className}
      data-testid="live-explain-toggle"
    >
      <ToggleGroupItem value="expert" disabled={clientView} className="h-6 px-2 text-[11px]">
        {copy.expert}
      </ToggleGroupItem>
      <ToggleGroupItem value="client" disabled={clientView} className="h-6 px-2 text-[11px]">
        {copy.client}
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

/**
 * The module's title, reading sentence and body at its level. A module whose headline is technical
 * says so at the client level instead of drawing it; removed figures are named under the body.
 */
export function ExplainedModule({
  module,
  size,
  className,
  showHeader = true,
  renderBody,
}: {
  module: LiveModule;
  size?: ArchetypeSize;
  className?: string;
  showHeader?: boolean;
  /** Draws the module at its level; read-only surfaces leave it out and get the archetype body. */
  renderBody?: (module: LiveModule) => ReactNode;
}) {
  const copy = useShareCopy();
  const { level, explained } = useModuleExplain(module);
  return (
    <div
      className={cn('flex min-w-0 flex-col gap-2', className)}
      data-explain-level={level}
      data-testid="live-explained-module"
    >
      {showHeader ? (
        <div className="space-y-0.5">
          <h3 className="text-sm font-medium tracking-tight text-foreground">
            {explained.module.title}
          </h3>
          {explained.module.reason ? (
            <p className="text-xs text-muted-foreground" data-testid="live-reading-sentence">
              {explained.module.reason}
            </p>
          ) : null}
        </div>
      ) : null}
      {explained.technical && level === 'client' ? (
        <p
          className="flex items-center gap-1.5 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground"
          data-testid="live-explain-technical"
        >
          <EyeOff className="size-3.5 shrink-0" aria-hidden="true" />
          {copy.technicalHidden}
        </p>
      ) : renderBody ? (
        renderBody(explained.module)
      ) : (
        <ArchetypeBody module={explained.module} {...(size ? { size } : {})} />
      )}
      {level === 'client' && explained.removed.length > 0 && !explained.technical ? (
        <p className="text-[11px] text-muted-foreground" data-testid="live-explain-removed">
          {copy.hiddenFigures(explained.removed.join(', '))}
        </p>
      ) : null}
    </div>
  );
}
