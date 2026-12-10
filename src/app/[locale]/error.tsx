'use client';

import { useParams, useRouter } from 'next/navigation';
import { startTransition, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { isUiLocale } from '@/i18n/config';
import en from '@/i18n/emergency/en.json';
import es from '@/i18n/emergency/es.json';
import pt from '@/i18n/emergency/pt-BR.json';

/**
 * Catches what the app's layouts throw, the post-auth layout's brand read above all: a failed
 * read there used to look like "no brands" and sent users to onboarding. It keeps the in-app
 * page with a retry where global-error.tsx would replace the whole document. Copy comes from the
 * emergency catalogs so the boundary needs no translation provider.
 */
const messages = { en, 'pt-BR': pt, es };

export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const { locale } = useParams<{ locale?: string }>();
  const text = messages[isUiLocale(locale) ? locale : 'en'];

  useEffect(() => {
    console.error('[locale] route error:', error);
    // A boundary handles the error, so PostHog's window-level capture never sees it.
    // ponytail: inline until workshop/library's reportBoundaryError lands, then call that.
    void import('posthog-js')
      .then(({ default: posthog }) =>
        posthog.captureException(error, {
          boundary: 'locale',
          ...(error.digest ? { digest: error.digest } : {}),
        }),
      )
      .catch(() => {});
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6">
      <h2 className="text-lg font-semibold text-foreground">{text.title}</h2>
      <p className="max-w-md text-center text-sm text-muted-foreground">{text.description}</p>
      {/* reset() alone re-renders the failed server payload; refresh() refetches the segment. */}
      <Button
        onClick={() =>
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
        size="lg"
      >
        {text.reload}
      </Button>
    </div>
  );
}
