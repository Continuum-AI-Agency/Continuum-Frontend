'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { setUiLocaleAction } from '@/i18n/actions';
import { isUiLocale, uiLocales } from '@/i18n/config';
import { useRouter } from '@/i18n/navigation';
import { trackSettingsChange } from '@/lib/settings/telemetry';
import { cn } from '@/lib/utils';

const languageNames = { en: 'English', 'pt-BR': 'Português (Brasil)', es: 'Español' };

type LanguageSelectorProps = {
  scope: 'account' | 'browser';
  /** Settings names it apart from a brand's content language. */
  label?: string;
  /**
   * For a surface that is dark in both themes, such as the login sky. Uses the wordmark's own
   * light color: the light theme repaints every `text-white` class dark (globals.css).
   */
  onDark?: boolean;
};

export function LanguageSelector({ scope, label, onDark = false }: LanguageSelectorProps) {
  const quiet = cn('text-xs', onDark ? 'text-[#f3efe6]/75' : 'text-muted-foreground');
  const locale = useLocale();
  const t = useTranslations('common');
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function changeLanguage(value: unknown) {
    if (!isUiLocale(value) || value === locale) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await setUiLocaleAction(value, scope);
        if (!result.success) {
          setError(result.error);
          return;
        }
        trackSettingsChange('interface_language_changed', { locale: value, scope });
        router.refresh();
      } catch {
        setError(t('languageSaveFailed'));
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <span id={id} className={quiet}>
        {label ?? t('language')}
      </span>
      <RadioGroup
        value={locale}
        onValueChange={changeLanguage}
        disabled={pending}
        aria-labelledby={id}
        aria-describedby={error ? `${id}-error` : undefined}
        aria-busy={pending}
        className="flex flex-wrap gap-x-4 gap-y-2"
      >
        {uiLocales.map((language) => (
          <label
            key={language}
            htmlFor={`${id}-${language}`}
            className={cn('inline-flex items-center gap-2 text-sm', onDark && 'text-[#f3efe6]')}
          >
            <RadioGroupItem id={`${id}-${language}`} value={language} />
            {languageNames[language]}
          </label>
        ))}
      </RadioGroup>
      {pending && (
        <span role="status" className={quiet}>
          {t('saving')}
        </span>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className={cn('text-xs', onDark ? 'text-red-300' : 'text-destructive')}>
          {error}
        </p>
      )}
    </div>
  );
}