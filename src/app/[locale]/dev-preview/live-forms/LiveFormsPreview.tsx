'use client';

// Draws every (module, form) pair at every width in `?w=` (default 280,360,460,600,820 px) in a
// cell as tall as the canvas gives it (18rem, 22rem for L/XL), framed like LiveModuleFrame.
// `?form=<id>` keeps one form, `?type=<type>` one module type, `?data=1` adds the data view.

import type { LiveModule } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Component, type ReactNode, useMemo, useState } from 'react';
import { ArchetypeBody, LIVE_ARCHETYPES } from '@/components/live/archetypes';
import { candidatesFor, formById, shapeOfModule, VisualCard } from '@/components/live/forms';
import { cn } from '@/lib/utils';

/** One cell that throws must not blank the page: it says so, and the bench counts it. */
class CellBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  render() {
    if (this.state.error)
      return (
        <p className="text-destructive text-xs" data-fit-crash={this.state.error}>
          {this.state.error}
        </p>
      );
    return this.props.children;
  }
}

const DEFAULT_WIDTHS = [280, 360, 460, 600, 820];

type Case = { key: string; module: LiveModule; formId: string | null };

function casesOf(modules: readonly LiveModule[], formFilter: string | null, typeFilter: string | null): Case[] {
  const seen = new Set<string>();
  const out: Case[] = [];
  for (const module of modules) {
    if (module.envelope.status !== 'ready') continue;
    if (typeFilter && module.type !== typeFilter) continue;
    const shape = shapeOfModule(module);
    const forms = shape ? candidatesFor(shape).map((form) => form.id) : [];
    const ids: (string | null)[] = forms.length ? forms : [null];
    for (const formId of ids) {
      if (formFilter && formId !== formFilter) continue;
      // One case per (type, form): the same type on two brands draws the same way.
      const key = `${module.type}:${formId ?? 'renderer'}:${module.id.slice(0, 8)}`;
      const dedupe = `${module.type}:${formId ?? 'renderer'}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      out.push({ key, module, formId });
    }
  }
  return out;
}

function Cell({ item, width }: { item: Case; width: number }) {
  const { module, formId } = item;
  const tall = module.size === 'L' || module.size === 'XL';
  const shape = shapeOfModule(module);
  const form = formId ? formById(formId) : undefined;
  const Renderer = LIVE_ARCHETYPES[module.archetype];
  const data = module.envelope.status === 'ready' ? module.envelope.data : undefined;
  return (
    <div
      className={cn('shrink-0 [container-type:size] [container-name:piece]', tall ? 'h-[22rem]' : 'h-[18rem]')}
      data-fit-case={item.key}
      data-fit-form={formId ?? 'renderer'}
      data-fit-type={module.type}
      data-fit-width={width}
      style={{ width }}
    >
      <article className="@container relative flex h-full min-w-0 flex-col overflow-hidden rounded-[14px] border border-border/70 bg-card text-card-foreground">
        <header className="flex min-w-0 items-center gap-1.5 px-3.5 pt-3">
          <h3 className="min-w-0 truncate font-semibold text-[13.5px] text-foreground tracking-tight">
            {module.title}
          </h3>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 pt-2 pb-3" data-fit-body="">
          <CellBoundary>
          {form && shape ? (
            <div className="@container/body min-w-0">
              <VisualCard
                dataView={<Renderer data={data} module={module} size={module.size} />}
                form={form}
                module={module}
                shape={shape}
                size={module.size}
              />
            </div>
          ) : (
            <ArchetypeBody module={module} view="data" />
          )}
          </CellBoundary>
        </div>
      </article>
    </div>
  );
}

export function LiveFormsPreview({ modules }: { modules: LiveModule[] }) {
  const params = useSearchParams();
  const widths = (params.get('w') ?? '')
    .split(',')
    .map(Number)
    .filter((value) => value > 0);
  // A few renderers (an executable form) read through React Query, as they do on the canvas.
  const [queryClient] = useState(() => new QueryClient());
  const cases = useMemo(
    () => casesOf(modules, params.get('form'), params.get('type')),
    [modules, params],
  );
  return (
    <QueryClientProvider client={queryClient}>
    <main className="flex flex-col gap-8 bg-background p-6" data-testid="live-forms-preview">
      <p className="text-muted-foreground text-sm">
        {cases.length} cases × {(widths.length ? widths : DEFAULT_WIDTHS).length} widths
      </p>
      {cases.map((item) => (
        <section className="flex flex-col gap-2" key={item.key}>
          <h2 className="font-mono text-xs">
            {item.module.type} · {item.module.archetype} · {item.formId ?? 'renderer'}
          </h2>
          <div className="flex flex-wrap items-start gap-4">
            {(widths.length ? widths : DEFAULT_WIDTHS).map((width) => (
              <Cell item={item} key={width} width={width} />
            ))}
          </div>
        </section>
      ))}
    </main>
    </QueryClientProvider>
  );
}
