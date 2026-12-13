'use client';

// The Live gallery (dev only, /[locale]/live-gallery): every archetype in every state and every
// visual form, in English and Spanish, each in a fixed slot the size of a canvas cell, drawn by
// the real components (<ArchetypeBody/>, <VisualCard/>). It is the surface the visual safety net
// screenshots and audits (e2e/live-visual). Query params narrow it:
//   ?lang=en|es   one language (default both) · ?kind=archetype|form · ?state=<gallery state>
//   ?only=<substring of an item id>

import type { LiveSize } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { type AbstractIntlMessages, NextIntlClientProvider, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { ArchetypeBody } from '../archetypes/ArchetypeBody';
import { LIVE_ARCHETYPES } from '../archetypes/registry';
import { formById, shapeOfModule, VisualCard } from '../forms';
import type { GalleryLocale } from './fixtures';
import { type GalleryItem, galleryItems } from './items';

/** Canvas cells: S/M sit in the rail (4 of 12 columns), L/XL in the focus zone. */
const SLOT: Record<LiveSize, { width: number; height: number }> = {
  S: { width: 300, height: 288 },
  M: { width: 380, height: 288 },
  L: { width: 620, height: 352 },
  XL: { width: 820, height: 352 },
};

const LOCALES: readonly GalleryLocale[] = ['en', 'es'];

function formatAsOf(asOf: string | undefined, locale: GalleryLocale): string | null {
  if (!asOf) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(asOf),
  );
}

function ItemBody({ item }: { item: GalleryItem }) {
  const { module } = item;
  if (item.kind === 'archetype') return <ArchetypeBody module={module} />;
  const form = item.formId ? formById(item.formId) : undefined;
  const shape = shapeOfModule(module);
  if (!form || !shape) return <ArchetypeBody module={module} />;
  const Renderer = LIVE_ARCHETYPES[module.archetype];
  const data = module.envelope.status === 'ready' ? module.envelope.data : undefined;
  return (
    <div className="@container/body h-full min-w-0">
      <VisualCard
        dataView={<Renderer data={data} module={module} size={module.size} />}
        form={form}
        module={module}
        shape={shape}
        size={module.size}
      />
    </div>
  );
}

function GallerySlot({ item }: { item: GalleryItem }) {
  const t = useTranslations('dashboard');
  const slot = SLOT[item.module.size];
  const asOf = item.state === 'stale' ? formatAsOf(item.module.envelope.asOf, item.locale) : null;
  const label =
    item.kind === 'form'
      ? `${item.formId} · ${item.archetype}`
      : `${item.archetype} · ${item.state}`;
  return (
    <figure className="flex min-w-0 flex-col gap-1.5" data-gallery-item={item.id}>
      <figcaption className="flex min-w-0 items-baseline justify-between gap-2 font-mono text-[11px] text-muted-foreground">
        <span className="truncate">{label}</span>
        <span className="shrink-0">
          {item.module.size} · {item.locale}
        </span>
      </figcaption>
      <div
        className="[container-type:size] [container-name:piece]"
        style={{ width: slot.width, maxWidth: 'calc(100vw - 32px)', height: slot.height }}
      >
        <article
          aria-label={item.module.title}
          className={cn(
            '@container relative flex h-full min-w-0 flex-col overflow-hidden rounded-[14px] border bg-card text-card-foreground',
            item.module.envelope.status === 'pending'
              ? 'border-dashed border-border bg-card/70'
              : 'border-border/70',
          )}
          data-envelope={item.module.envelope.status}
        >
          <header className="flex min-w-0 items-center gap-1.5 px-3.5 pt-3">
            <h3 className="min-w-0 truncate font-semibold text-[13.5px] text-foreground tracking-tight">
              {item.module.title}
            </h3>
            {asOf ? (
              <span
                className="ml-auto shrink-0 text-[11px] text-muted-foreground"
                data-gallery-as-of=""
              >
                {t('live_module_as_of', { time: asOf })}
              </span>
            ) : null}
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 pt-2 pb-3">
            <ItemBody item={item} />
          </div>
        </article>
      </div>
    </figure>
  );
}

function LocaleSection({
  locale,
  messages,
  filter,
}: {
  locale: GalleryLocale;
  messages: AbstractIntlMessages;
  filter: (item: GalleryItem) => boolean;
}) {
  const { items, uncoveredForms } = useMemo(() => galleryItems(locale), [locale]);
  const shown = items.filter(filter);
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <section
        aria-label={`Live gallery (${locale})`}
        className="flex flex-col gap-4"
        data-gallery-locale={locale}
        lang={locale}
      >
        <h2 className="font-semibold text-foreground text-lg">
          {locale === 'es' ? 'Español' : 'English'} · {shown.length}
        </h2>
        {uncoveredForms.length > 0 ? (
          <p className="text-destructive text-sm" data-gallery-uncovered={uncoveredForms.join(',')}>
            No fixture fits: {uncoveredForms.join(', ')}
          </p>
        ) : null}
        <div className="flex flex-wrap items-start gap-4">
          {shown.map((item) => (
            <GallerySlot item={item} key={item.id} />
          ))}
        </div>
      </section>
    </NextIntlClientProvider>
  );
}

export function LiveGallery({
  messages,
}: {
  messages: Record<GalleryLocale, AbstractIntlMessages>;
}) {
  const params = useSearchParams();
  // Executable forms preview through React Query mutations, as they do on the canvas.
  const [queryClient] = useState(() => new QueryClient());
  // Drawn in the browser only: relative times ("2 hours ago") read the clock, and the specs freeze
  // the browser's clock, so a server render would disagree with the first client paint.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const lang = params.get('lang');
  const kind = params.get('kind');
  const state = params.get('state');
  const only = params.get('only');
  const filter = (item: GalleryItem) =>
    (!kind || item.kind === kind) &&
    (!state || item.state === state) &&
    (!only || item.id.includes(only));
  const locales = LOCALES.filter((locale) => !lang || locale === lang);
  if (!mounted) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <main
        className="flex min-h-screen flex-col gap-10 bg-background p-4 text-foreground sm:p-6"
        data-testid="live-gallery"
      >
        <h1 className="font-semibold text-xl">Live gallery</h1>
        {locales.map((locale) => (
          <LocaleSection filter={filter} key={locale} locale={locale} messages={messages[locale]} />
        ))}
      </main>
    </QueryClientProvider>
  );
}
