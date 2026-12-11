'use client';

// The Live page's language, two quiet letters in the header ("EN · ES"): the one being read is in
// the foreground, the other muted. Choosing one sets Live's language and the account's, so the
// whole page follows (lib/live/liveLocale.actions.ts), then re-renders the page in it.

import type { LiveLocale } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { useRouter } from '@/i18n/navigation';
import { setLiveLocaleAction } from '@/lib/live/liveLocale.actions';
import { cn } from '@/lib/utils';

const LANGUAGES: ReadonlyArray<{ locale: LiveLocale; short: string; name: string }> = [
  { locale: 'en', short: 'EN', name: 'English' },
  { locale: 'es', short: 'ES', name: 'Español' },
];

export function LiveLanguageToggle() {
  const current = useLocale() === 'es' ? 'es' : 'en';
  const t = useTranslations('dashboard');
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const choose = (locale: LiveLocale) => {
    if (locale === current || pending) return;
    startTransition(async () => {
      const result = await setLiveLocaleAction(locale);
      if (result.success) router.refresh();
    });
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a pair of toggle buttons, not a form field set
    <div
      role="group"
      aria-label={t('live_language')}
      aria-busy={pending}
      className={cn(
        'hidden items-center text-[11px] font-medium tracking-wide sm:inline-flex',
        pending && 'opacity-60',
      )}
      data-testid="live-language"
    >
      {LANGUAGES.map((language, index) => (
        <span key={language.locale} className="inline-flex items-center">
          {index > 0 ? (
            <span aria-hidden="true" className="px-0.5 text-muted-foreground/50">
              ·
            </span>
          ) : null}
          <button
            type="button"
            lang={language.locale}
            aria-label={language.name}
            aria-pressed={language.locale === current}
            onClick={() => choose(language.locale)}
            className={cn(
              'rounded px-1 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              language.locale === current
                ? 'text-foreground'
                : 'text-muted-foreground/70 hover:text-foreground',
            )}
            data-testid={`live-language-${language.locale}`}
          >
            {language.short}
          </button>
        </span>
      ))}
    </div>
  );
}
