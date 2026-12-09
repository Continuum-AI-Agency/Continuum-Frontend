'use client';

// The body of a Live module in the interactive Live shell (LiveModuleFrame), with lane M's
// additions where they apply: a ready scenario draws with "Aplicar este escenario"
// (ScenarioWithApply) and a ready timeseries with a Watchman threshold draws with its drag handle
// (ThresholdTimeseries). Every other module, and every module that is not ready, is the archetype
// body as before. Read-only surfaces (a shared snapshot, the archetype gallery) keep using
// ArchetypeBody directly, so they never offer a write.

import {
  type LiveModule,
  parseArchetypeData,
  type ScenarioData,
  type TimeseriesData,
} from '@continuum/contracts';
import { useMemo } from 'react';
import { ArchetypeBody } from '../archetypes/ArchetypeBody';
import type { ArchetypeSize } from '../archetypes/types';
import { ScenarioWithApply } from './ScenarioWithApply';
import { draggableThresholds, ThresholdTimeseries } from './ThresholdTimeseries';

type MoneyView =
  | { kind: 'scenario'; data: ScenarioData }
  | { kind: 'threshold'; data: TimeseriesData }
  | null;

/** Which money view a module draws with, or null for the plain archetype body. */
export function moneyViewOf(module: LiveModule): MoneyView {
  if (module.envelope.status !== 'ready' || module.envelope.data === undefined) return null;
  if (module.archetype === 'scenario') {
    const parsed = parseArchetypeData('scenario', module.envelope.data);
    return parsed.ok ? { kind: 'scenario', data: parsed.data } : null;
  }
  if (module.archetype === 'timeseries') {
    const parsed = parseArchetypeData('timeseries', module.envelope.data);
    if (!parsed.ok) return null;
    return draggableThresholds(parsed.data).length > 0
      ? { kind: 'threshold', data: parsed.data }
      : null;
  }
  return null;
}

export function MoneyModuleBody({
  module,
  size,
  className,
}: {
  module: LiveModule;
  size?: ArchetypeSize;
  className?: string;
}) {
  const view = useMemo(() => moneyViewOf(module), [module]);
  if (!view) return <ArchetypeBody className={className} module={module} size={size} />;
  const drawn = size ?? module.size;
  return (
    <div
      className={['@container/body min-w-0', className].filter(Boolean).join(' ')}
      data-body-archetype={module.archetype}
      data-body-size={drawn}
      data-envelope-status={module.envelope.status}
      data-module-id={module.id}
      data-module-type={module.type}
      data-money-view={view.kind}
    >
      {view.kind === 'scenario' ? (
        <ScenarioWithApply data={view.data} module={module} size={drawn} />
      ) : (
        <ThresholdTimeseries data={view.data} module={module} size={drawn} />
      )}
    </div>
  );
}
