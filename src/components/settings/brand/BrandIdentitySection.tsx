'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, useTransition } from 'react';
import {
  type BrandSettingFailure,
  renameBrandProfileAction,
  updateBrandContentLanguageAction,
  updateBrandTimezoneAction,
} from '@/app/[locale]/(post-auth)/settings/actions';
import { TimezoneCombobox } from '@/components/automations/AutomationBuilder/TimezoneCombobox';
import { useActiveBrandContext } from '@/components/providers/ActiveBrandProvider';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
  FieldTitle,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/ToastProvider';
import { useUiErrorMessage } from '@/i18n/errors';
import { timezoneLabel } from '@/lib/time/timezoneLabel';
import { SettingsLogoUploader } from '../SettingsLogoUploader';
import { ContentLanguageCombobox } from './ContentLanguageCombobox';
import { CopyBrandIdButton } from './CopyBrandIdButton';

type BrandProfileMeta = {
  id: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
};

type BrandIdentitySectionProps = {
  brandName: string;
  logoPath: string | null;
  profile?: BrandProfileMeta;
  canEdit: boolean;
  /** Null when nothing is pinned yet — the backend then detects it from the brand's
   *  own posts on the next generation and writes the answer back here. */
  contentLanguage?: string | null;
  timezone?: string;
};

export function BrandIdentitySection({
  brandName: initialName,
  logoPath,
  profile,
  canEdit,
  contentLanguage: initialLanguage = null,
  timezone: initialTimezone = 'UTC',
}: BrandIdentitySectionProps) {
  const uiLocale = useLocale();

  const uiErrorMessage = useUiErrorMessage();

  const tUi = useTranslations('settings');

  const { show } = useToast();
  const { activeBrandId, updateBrandName } = useActiveBrandContext();
  const [isPending, startTransition] = useTransition();
  const [brandName, setBrandName] = useState(initialName);
  const [contentLanguage, setContentLanguage] = useState(initialLanguage ?? '');
  const [timezone, setTimezone] = useState(initialTimezone);
  // What the server holds, so each Save is enabled only for a change it would make.
  const [saved, setSaved] = useState({
    name: initialName,
    language: initialLanguage ?? '',
    timezone: initialTimezone,
  });
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setBrandName(initialName);
    setSaved((current) => ({ ...current, name: initialName }));
  }, [initialName]);

  useEffect(() => {
    setContentLanguage(initialLanguage ?? '');
    setSaved((current) => ({ ...current, language: initialLanguage ?? '' }));
  }, [initialLanguage]);

  useEffect(() => {
    setTimezone(initialTimezone);
    setSaved((current) => ({ ...current, timezone: initialTimezone }));
  }, [initialTimezone]);

  const brandSettingFailure = (reason: BrandSettingFailure) =>
    reason === 'not_allowed'
      ? tUi('m_953ebfa711')
      : reason === 'unknown_timezone'
        ? tUi('brandTimezoneUnknown')
        : reason === 'invalid_language'
          ? tUi('contentLanguageInvalid')
          : tUi('m_78f9b86ec5');

  const handleTimezoneSave = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateBrandTimezoneAction(activeBrandId, timezone).catch(
        () => ({ ok: false, reason: 'failed' }) as const,
      );
      if (result.ok) {
        setSaved((current) => ({ ...current, timezone }));
        show({
          title: tUi('brandTimezoneSaved'),
          description: tUi('brandTimezoneSavedDescription', {
            timezone: timezoneLabel(timezone, uiLocale),
          }),
          variant: 'success',
        });
        return;
      }
      show({
        title: tUi('brandTimezoneSaveFailed'),
        description: brandSettingFailure(result.reason),
        variant: 'error',
      });
    });
  };

  const handleLanguageSave = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateBrandContentLanguageAction(activeBrandId, contentLanguage).catch(
        () => ({ ok: false, reason: 'failed' }) as const,
      );
      if (result.ok) {
        setSaved((current) => ({ ...current, language: contentLanguage }));
        show({
          title: tUi('m_9953412879'),
          description: contentLanguage.trim()
            ? tUi('m_f86b975dfd', { v0: String(contentLanguage.trim()) })
            : tUi('m_1e7cef9323'),
          variant: 'success',
        });
        return;
      }
      show({
        title: tUi('m_72bf415ad7'),
        description: brandSettingFailure(result.reason),
        variant: 'error',
      });
    });
  };

  const dates = useMemo(() => {
    if (!profile || !mounted) return null;
    return {
      createdAt: new Date(profile.createdAt).toLocaleDateString(uiLocale, { dateStyle: 'medium' }),
      updatedAt: new Date(profile.updatedAt).toLocaleDateString(uiLocale, { dateStyle: 'medium' }),
    };
  }, [profile, mounted, uiLocale]);

  const handleRename = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = brandName.trim();
    if (!trimmed) {
      show({ title: tUi('m_3cb8eeb8a4'), description: tUi('m_21f57ca992'), variant: 'error' });
      return;
    }
    startTransition(async () => {
      try {
        await renameBrandProfileAction(activeBrandId, trimmed);
        setBrandName(trimmed);
        setSaved((current) => ({ ...current, name: trimmed }));
        updateBrandName(activeBrandId, trimmed);
        show({ title: tUi('m_269b76042f'), description: tUi('m_1617199c0d'), variant: 'success' });
      } catch (error) {
        show({
          title: tUi('m_85aa47dd98'),
          description: error instanceof Error ? uiErrorMessage(error) : tUi('m_e3cc08251b'),
          variant: 'error',
        });
      }
    });
  };

  return (
    <FieldGroup>
      {!canEdit ? (
        <Alert className="border-warning/30 bg-warning/10">
          <AlertDescription className="text-warning">{tUi('m_953ebfa711')}</AlertDescription>
        </Alert>
      ) : null}
      <form onSubmit={handleRename} className="flex flex-wrap items-start gap-6">
        <SettingsLogoUploader
          brandId={activeBrandId}
          brandName={brandName}
          initialLogoPath={logoPath}
          disabled={!canEdit}
        />
        <Field className="min-w-0 flex-1 basis-64">
          <FieldLabel htmlFor="settings-brand-name">{tUi('m_6b4b8b5df0')}</FieldLabel>
          <div className="flex flex-wrap items-center gap-3">
            <Input
              id="settings-brand-name"
              value={brandName}
              onChange={(event) => setBrandName(event.target.value)}
              className="min-w-0 flex-1 sm:max-w-sm"
              disabled={!canEdit}
            />
            <Button
              type="submit"
              variant="outline"
              disabled={isPending || !canEdit || brandName.trim() === saved.name}
            >
              {tUi('m_8ce686405a')}
            </Button>
          </div>
          <FieldDescription className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate font-mono">{activeBrandId}</span>
            <CopyBrandIdButton brandId={activeBrandId} />
            {dates ? (
              <span>
                {tUi('brandCreatedUpdated', { created: dates.createdAt, updated: dates.updatedAt })}
              </span>
            ) : null}
          </FieldDescription>
        </Field>
      </form>

      <FieldSeparator />

      <form onSubmit={handleLanguageSave}>
        <Field>
          <FieldTitle>{tUi('m_9dc8357635')}</FieldTitle>
          <FieldDescription className="max-w-prose">{tUi('m_7903c85743')}</FieldDescription>
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-full max-w-sm">
              <ContentLanguageCombobox
                value={contentLanguage}
                onChange={setContentLanguage}
                disabled={!canEdit}
              />
            </div>
            <Button
              type="submit"
              variant="outline"
              disabled={isPending || !canEdit || contentLanguage === saved.language}
            >
              {tUi('m_af5a1075cf')}
            </Button>
          </div>
        </Field>
      </form>

      <FieldSeparator />

      <form onSubmit={handleTimezoneSave}>
        <Field>
          <FieldTitle>{tUi('brandTimezoneLabel')}</FieldTitle>
          <FieldDescription className="max-w-prose">{tUi('brandTimezoneHelp')}</FieldDescription>
          {saved.timezone === 'UTC' ? (
            <p className="text-sm text-warning">{tUi('brandTimezoneNotSet')}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-full max-w-sm">
              <TimezoneCombobox value={timezone} onChange={setTimezone} disabled={!canEdit} />
            </div>
            <Button
              type="submit"
              variant="outline"
              disabled={isPending || !canEdit || timezone === saved.timezone}
            >
              {tUi('brandTimezoneSave')}
            </Button>
          </div>
        </Field>
      </form>
    </FieldGroup>
  );
}
