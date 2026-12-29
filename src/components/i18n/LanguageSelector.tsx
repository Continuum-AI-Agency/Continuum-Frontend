'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';
import { ChevronDown } from '@/components/icons';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { setUiLocaleAction } from '@/i18n/actions';
import { isUiLocale, uiLocales } from '@/i18n/config';
import { useRouter } from '@/i18n/navigation';
import { trackSettingsChange } from '@/lib/settings/telemetry';

const languageNames = { en: 'English', 'pt-BR': 'Português (Brasil)', es: 'Español' };

type LanguageSelectorProps = {
  scope: 'account' | 'browser';
  /** Settings names it apart from a brand's content language. */
  label?: string;
  /** `menu` is one quiet line, for a page where language is not the subject. */
  variant?: 'list' | 'menu';
};

const quiet = 'text-xs text-muted-foreground';

export function LanguageSelector({ scope, label, variant = 'list' }: LanguageSelectorProps) {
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

  const saveError = error && (
    <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
      {error}
    </p>
  );

  if (variant === 'menu') {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="relative">
          <select
            aria-label={label ?? t('language')}
            aria-describedby={error ? `${id}-error` : undefined}
            aria-busy={pending}
            value={locale}
            disabled={pending}
            onChange={(event) => changeLanguage(event.target.value)}
            className="field-sizing-content min-h-11 cursor-pointer appearance-none rounded-md bg-transparent pl-3 pr-8 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/45 disabled:opacity-50"
          >
            {uiLocales.map((language) => (
              <option key={language} value={language} className="bg-background text-foreground">
                {languageNames[language]}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
        {saveError}
      </div>
    );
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
            className="inline-flex items-center gap-2 text-sm"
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
      {saveError}
    </div>
  );
}
