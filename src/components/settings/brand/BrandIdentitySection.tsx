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
import { trackSettingsChange } from '@/lib/settings/telemetry';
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
  // What the server holds: a setting saves only a change, and a failed save restores it.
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

  // Each setting saves itself when it is chosen; a failed save puts the stored value back.
  const saveTimezone = (next: string) => {
    setTimezone(next);
    if (next === saved.timezone) return;
    startTransition(async () => {
      const result = await updateBrandTimezoneAction(activeBrandId, next).catch(
        () => ({ ok: false, reason: 'failed' }) as const,
      );
      if (result.ok) {
        setSaved((current) => ({ ...current, timezone: next }));
        trackSettingsChange('brand_identity_saved', { field: 'timezone' });
        show({
          title: tUi('brandTimezoneSaved'),
          description: tUi('brandTimezoneSavedDescription', {
            timezone: timezoneLabel(next, uiLocale),
          }),
          variant: 'success',
        });
        return;
      }
      setTimezone(saved.timezone);
      show({
        title: tUi('brandTimezoneSaveFailed'),
        description: brandSettingFailure(result.reason),
        variant: 'error',
      });
    });
  };

  const saveLanguage = (next: string) => {
    setContentLanguage(next);
    if (next === saved.language) return;
    startTransition(async () => {
      const result = await updateBrandContentLanguageAction(activeBrandId, next).catch(
        () => ({ ok: false, reason: 'failed' }) as const,
      );
      if (result.ok) {
        setSaved((current) => ({ ...current, language: next }));
        trackSettingsChange('brand_identity_saved', { field: 'content_language' });
        show({
          title: tUi('m_9953412879'),
          description: next.trim()
            ? tUi('m_f86b975dfd', { v0: String(next.trim()) })
            : tUi('m_1e7cef9323'),
          variant: 'success',
        });
        return;
      }
      setContentLanguage(saved.language);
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

  const saveName = () => {
    const trimmed = brandName.trim();
    // Enter submits and the field then blurs: one rename, not two.
    if (trimmed === saved.name || isPending) return;
    if (!trimmed) {
      setBrandName(saved.name);
      show({ title: tUi('m_3cb8eeb8a4'), description: tUi('m_21f57ca992'), variant: 'error' });
      return;
    }
    startTransition(async () => {
      try {
        await renameBrandProfileAction(activeBrandId, trimmed);
        setBrandName(trimmed);
        setSaved((current) => ({ ...current, name: trimmed }));
        updateBrandName(activeBrandId, trimmed);
        trackSettingsChange('brand_identity_saved', { field: 'name' });
        show({ title: tUi('m_269b76042f'), description: tUi('m_1617199c0d'), variant: 'success' });
      } catch (error) {
        setBrandName(saved.name);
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
      <form
        onSubmit={(event) => {
          event.preventDefault();
          saveName();
        }}
        className="flex flex-wrap items-start gap-6"
      >
        <SettingsLogoUploader
          brandId={activeBrandId}
          brandName={brandName}
          initialLogoPath={logoPath}
          disabled={!canEdit}
        />
        <Field className="min-w-0 flex-1 basis-64">
          <FieldLabel htmlFor="settings-brand-name">{tUi('m_6b4b8b5df0')}</FieldLabel>
          <Input
            id="settings-brand-name"
            value={brandName}
            onChange={(event) => setBrandName(event.target.value)}
            onBlur={saveName}
            className="min-w-0 sm:max-w-sm"
            disabled={!canEdit}
          />
          {canEdit ? <FieldDescription>{tUi('savesOnBlur')}</FieldDescription> : null}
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

      <Field>
        <FieldTitle>{tUi('m_9dc8357635')}</FieldTitle>
        <FieldDescription className="max-w-prose">{tUi('m_7903c85743')}</FieldDescription>
        <div className="w-full max-w-sm">
          <ContentLanguageCombobox
            value={contentLanguage}
            onChange={saveLanguage}
            disabled={!canEdit || isPending}
          />
        </div>
      </Field>

      <FieldSeparator />

      <Field>
        <FieldTitle>{tUi('brandTimezoneLabel')}</FieldTitle>
        <FieldDescription className="max-w-prose">{tUi('brandTimezoneHelp')}</FieldDescription>
        {saved.timezone === 'UTC' ? (
          <p className="text-sm text-warning">{tUi('brandTimezoneNotSet')}</p>
        ) : null}
        <div className="w-full max-w-sm">
          <TimezoneCombobox
            value={timezone}
            onChange={saveTimezone}
            disabled={!canEdit || isPending}
          />
        </div>
      </Field>
    </FieldGroup>
  );
}
