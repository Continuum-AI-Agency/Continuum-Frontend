'use client';

import type { OnboardingEvidenceFact, OnboardingSourceStatus } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, type RefObject, useId, useState } from 'react';
import { horizonDisplayFont } from '@/components/horizon/fonts';
import { ChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { paintableColors } from './brandGround';
import { useLogoUrl } from './useLogoUrl';

export type LiveBrand = {
  /** Empty until known. */
  name: string;
  /** A storage path or a web address. */
  logoPath: string | null;
  colors: string[];
  typography: { primary: string | null; secondary: string | null };
  /** With the customer's corrections already applied. */
  facts: OnboardingEvidenceFact[];
  sources: OnboardingSourceStatus[];
};

type LiveBrandPreviewProps = {
  brand: LiveBrand;
  /** The part drawn straight on the horizon, which keeps its storm off it. */
  identityRef?: RefObject<HTMLDivElement | null>;
  /** The creations, between the identity and the details so that neither moves the other. */
  children?: ReactNode;
};

const REVEAL = 'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200';

/** Halftone dots, largest first, like the print they sit in front of. */
const DOT_SIZES = ['size-10', 'size-8', 'size-6', 'size-5', 'size-4', 'size-3'];

const DETAILS = [
  ['offering', 'liveFieldOffering'],
  ['audience', 'liveFieldAudience'],
  ['location', 'liveFieldLocation'],
  ['language', 'liveFieldLanguage'],
  ['competitor', 'liveFieldCompetitor'],
] as const;

const SOURCE_NAMES = {
  website: 'liveSourceWebsite',
  instagram: 'liveSourceInstagram',
  facebook: 'liveSourceFacebook',
  documents: 'liveSourceDocuments',
  description: 'liveSourceDescription',
} as const;

/** The brand as far as it is known. It stays on screen through all of onboarding, and what is
 * already there keeps its place: rows that fill in later have their height from the start. */
export function LiveBrandPreview({ brand, identityRef, children }: LiveBrandPreviewProps) {
  const t = useTranslations('onboarding');
  const logoUrl = useLogoUrl(brand.logoPath);
  const colors = paintableColors(brand.colors).slice(0, DOT_SIZES.length);
  const typefaces = [brand.typography.primary, brand.typography.secondary].filter(Boolean);
  const started = Boolean(brand.name || brand.sources.length || brand.facts.length);

  return (
    <section aria-label={t('livePreviewLabel')} className="flex min-w-0 flex-col gap-6 lg:gap-8">
      <div ref={identityRef} className="flex w-fit max-w-full min-w-0 flex-col gap-3">
        <div className="flex h-12 min-w-0 items-center gap-4 lg:h-20">
          {logoUrl ? (
            // biome-ignore lint/performance/noImgElement: a signed or third-party address
            <img
              src={logoUrl}
              alt=""
              className={cn('size-12 shrink-0 rounded-lg object-contain lg:size-16', REVEAL)}
            />
          ) : null}
          <p
            data-brand-identity
            className={cn(
              horizonDisplayFont.className,
              'min-w-0 truncate text-[clamp(2rem,1.25rem+3vw,4rem)] leading-[1.2] tracking-tight',
            )}
          >
            {brand.name || (started ? t('liveUnnamed') : null)}
          </p>
        </div>
        <div className="flex h-10 min-w-0 items-center gap-4">
          {colors.length > 0 ? (
            <ul aria-label={t('liveColors')} className="flex shrink-0 items-center gap-1.5">
              {colors.map((color, index) => (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: a dot is its place in the row
                  key={index}
                  className={cn(
                    'rounded-full ring-1 ring-border motion-safe:transition-colors motion-safe:duration-300',
                    DOT_SIZES[index],
                    REVEAL,
                  )}
                  style={{ backgroundColor: color }}
                >
                  <span className="sr-only">{color}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {typefaces.length > 0 ? (
            <p className={cn('min-w-0 truncate text-sm text-muted-foreground', REVEAL)}>
              <span className="sr-only">{t('liveTypeface')} </span>
              {typefaces.join(', ')}
            </p>
          ) : null}
        </div>
        <SourceLine sources={brand.sources} />
      </div>
      {children}
      <Details facts={brand.facts} />
    </section>
  );
}

function SourceLine({ sources }: { sources: OnboardingSourceStatus[] }) {
  const t = useTranslations('onboarding');
  const locale = useLocale();
  const named = (status: OnboardingSourceStatus['status']) =>
    new Intl.ListFormat(locale).format(
      sources
        .filter((source) => source.status === status)
        .map((source) =>
          source.kind === 'website' && source.url
            ? new URL(source.url).hostname.replace(/^www\./, '')
            : t(SOURCE_NAMES[source.kind]),
        ),
    );
  const reading = named('reading');
  const ready = named('ready');
  const unreadable = named('unavailable');

  return (
    <p role="status" className="h-5 truncate text-sm text-muted-foreground">
      {reading
        ? t('liveReading', { source: reading })
        : unreadable
          ? t('liveUnreadable', { source: unreadable })
          : ready
            ? t('xpLiveFound', { source: ready })
            : null}
    </p>
  );
}

/** Folded behind a button on phones, so findings that arrive never push the active step down. */
function Details({ facts }: { facts: OnboardingEvidenceFact[] }) {
  const t = useTranslations('onboarding');
  const id = useId();
  const [open, setOpen] = useState(false);
  const summary = facts.find((fact) => fact.field === 'summary');
  const groups = DETAILS.map(([field, label]) => ({
    field,
    label: t(label),
    found: facts.filter((fact) => fact.field === field),
  })).filter((group) => group.found.length > 0);
  const empty = !summary && groups.length === 0;

  return (
    <div>
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={id}
        disabled={empty}
        onClick={() => setOpen(!open)}
        className={cn('-ml-2.5 lg:hidden', empty && 'invisible')}
      >
        {t('liveDetails')}
        <ChevronDown
          aria-hidden="true"
          className={cn('motion-safe:transition-transform', open && 'rotate-180')}
        />
      </Button>
      <div id={id} className={cn('flex-col gap-6 pt-3 lg:flex lg:pt-0', open ? 'flex' : 'hidden')}>
        {summary ? (
          <p className={cn('max-w-[60ch] text-base leading-relaxed text-pretty', REVEAL)}>
            {summary.value} <Suggested fact={summary} />
          </p>
        ) : null}
        <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {groups.map(({ field, label, found }) => (
            <div key={field} className={cn('min-w-0', REVEAL)}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              {found.map((fact) => (
                <dd key={fact.id} className="mt-1 text-sm leading-relaxed break-words">
                  {fact.value} <Suggested fact={fact} />
                </dd>
              ))}
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** Marks our own reading, so it is never taken for something a source or the customer said. */
function Suggested({ fact }: { fact: OnboardingEvidenceFact }) {
  const t = useTranslations('onboarding');
  if (fact.basis !== 'inferred') return null;
  return <span className="text-xs text-muted-foreground italic">{t('liveSuggested')}</span>;
}
