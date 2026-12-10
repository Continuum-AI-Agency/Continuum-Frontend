'use client';

import {
  type OrganicAudioCatalogResponse,
  type OrganicAudioSelection,
  type OrganicAudioTrack,
  type OrganicMusicSettings,
  organicAudioCatalogResponseSchema,
  organicAudioSelectionSchema,
  organicMusicSettingsSchema,
  type PublishFormat,
  type PublishPlatform,
} from '@continuum/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, ExternalLink, Loader2, Music2, RefreshCw, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { SliderField } from '@/components/ui/slider-field';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useValidationErrorMap } from '@/i18n/validation';
import { ApiError } from '@/lib/api/errors';
import { request } from '@/lib/api/http';
import { audioDurationLabel, selectDraftAudio } from '@/lib/organic/music';
import { MusicSummary } from './MusicSummary';

const filtersSchema = z.object({
  query: z.string().max(200),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
});
type Filters = z.infer<typeof filtersSchema>;
type Props = {
  brandId?: string;
  accountId?: string;
  platform: PublishPlatform;
  format: PublishFormat;
  audio: OrganicAudioSelection | undefined;
  disabled?: boolean;
  isSaving?: boolean;
  needsAttention?: boolean;
  invalidSelection?: boolean;
  onChange: (audio: OrganicAudioSelection | undefined, mode: 'typing' | 'discrete') => void;
};

function catalogError(error: unknown): 'musicPermissionError' | 'musicCatalogError' {
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
    return 'musicPermissionError';
  }
  return 'musicCatalogError';
}

export function MusicPickerRow({
  brandId,
  accountId,
  platform,
  format,
  audio,
  disabled,
  isSaving,
  needsAttention,
  invalidSelection,
  onChange,
}: Props) {
  const uiText = useTranslations('organic');
  const validationErrorMap = useValidationErrorMap();
  const [open, setOpen] = React.useState(false);
  const [tab, setTab] = React.useState('trending');
  const [catalog, setCatalog] = React.useState<OrganicAudioCatalogResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [mixError, setMixError] = React.useState<string | null>(null);
  const [settingsSaving, setSettingsSaving] = React.useState(false);
  const [reload, setReload] = React.useState(0);
  const fallbackId = React.useId();
  const regionId = React.useId();
  const filters = useForm<Filters>({
    resolver: zodResolver(filtersSchema, { error: validationErrorMap }),
    defaultValues: { query: '', countryCode: 'US' },
  });
  const query = useWatch({ control: filters.control, name: 'query' });
  const countryCode = useWatch({ control: filters.control, name: 'countryCode' });
  const supported = (platform === 'instagram' || platform === 'tiktok') && format === 'REEL';
  const previousTarget = React.useRef(`${brandId ?? ''}:${platform}:${format}:${accountId ?? ''}`);
  const target = `${brandId ?? ''}:${platform}:${format}:${accountId ?? ''}`;

  React.useEffect(() => {
    if (previousTarget.current === target) return;
    previousTarget.current = target;
    setOpen(false);
    setCatalog(null);
    setError(null);
  }, [target]);

  React.useEffect(() => {
    if (!open || !supported || !brandId || !accountId) return;
    const validFilters = filtersSchema.safeParse({ query, countryCode });
    if (!validFilters.success) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError(null);
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ brandId, accountId, platform });
      if (platform === 'tiktok' || tab === 'search')
        params.set('q', validFilters.data.query.trim());
      if (platform === 'tiktok') params.set('countryCode', validFilters.data.countryCode);
      void request<OrganicAudioCatalogResponse>({
        path: `/api/organic/audio/search?${params}`,
        schema: organicAudioCatalogResponseSchema,
        signal: controller.signal,
      })
        .then((value) => {
          if (active) setCatalog(value);
        })
        .catch((cause: unknown) => {
          if (active && !controller.signal.aborted) setError(uiText(catalogError(cause)));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, supported, brandId, accountId, platform, tab, query, countryCode, reload, uiText]);

  const update = (
    patch: Partial<OrganicAudioSelection>,
    mode: 'typing' | 'discrete' = 'discrete',
  ) => {
    if (!audio) return;
    const { selectedAt: _selectedAt, selectedBy: _selectedBy, ...current } = audio;
    const parsed = organicAudioSelectionSchema.safeParse({ ...current, ...patch });
    if (parsed.success) {
      setMixError(null);
      onChange(parsed.data, mode);
    } else setMixError(uiText('musicInvalidMix'));
  };
  const choose = (track: OrganicAudioTrack) => {
    if (!accountId || !catalog || !catalog.settings.enabled || !catalog.eligibility.eligible)
      return;
    setMixError(null);
    onChange(selectDraftAudio(track, accountId, catalog.settings, audio), 'discrete');
  };
  const saveSettings = async (enabled: boolean) => {
    if (!brandId || !catalog) return;
    setSettingsSaving(true);
    setError(null);
    try {
      const settings = await request<OrganicMusicSettings>({
        path: '/api/organic/audio/settings',
        method: 'PATCH',
        body: { brandId, enabled },
        schema: organicMusicSettingsSchema,
      });
      setCatalog((current) => (current ? { ...current, settings } : current));
      setReload((value) => value + 1);
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 403
          ? uiText('musicSettingsForbidden')
          : uiText('musicSettingsSaveFailed'),
      );
    } finally {
      setSettingsSaving(false);
    }
  };
  const unavailable = !supported
    ? uiText('musicUnsupportedPost')
    : !accountId
      ? uiText('musicChooseAccount')
      : !brandId
        ? uiText('musicChooseBrand')
        : null;
  const validFilters = filtersSchema.safeParse({ query, countryCode }).success;
  const canChoose =
    !disabled && validFilters && catalog?.settings.enabled && catalog.eligibility.eligible;
  const minimum = platform === 'instagram' ? 1 : 0;

  return (
    <section
      className="flex shrink-0 flex-col gap-2 border-t border-border py-2"
      aria-label={uiText('music_6eb00b4')}
      data-planner-music=""
    >
      <div className="flex min-w-0 items-center gap-2">
        <Music2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="text-xs font-medium">{uiText('music_6eb00b4')}</span>
        {isSaving ? (
          <Loader2
            className="size-3 animate-spin text-muted-foreground"
            aria-label={uiText('saving_music_88da842')}
          />
        ) : null}
        <Button
          size="xs"
          variant="ghost"
          className="ml-auto"
          disabled={disabled || Boolean(unavailable)}
          onClick={() => setOpen(true)}
        >
          {audio ? uiText('change_music_f534a7b') : uiText('add_music_611cc9a')}
        </Button>
        {audio && !disabled ? (
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={uiText('remove_music_a2b8744')}
            onClick={() => onChange(undefined, 'discrete')}
          >
            <X className="size-3" />
          </Button>
        ) : null}
      </div>
      {audio ? (
        <>
          <MusicSummary audio={audio} />
          <p className="text-2xs text-muted-foreground">
            {uiText('the_video_preview_uses_its_original_audio_sel_f7c4a4a')}
          </p>
        </>
      ) : null}
      {invalidSelection ? (
        <p role="alert" className="text-xs text-destructive">
          {uiText('the_saved_music_choice_is_invalid_for_this_po_eecb5ab')}
        </p>
      ) : null}
      {needsAttention ? (
        <p role="alert" className="text-xs text-muted-foreground">
          {uiText('the_platform_may_have_accepted_this_post_veri_6de5707')}
        </p>
      ) : null}
      {unavailable ? <p className="text-2xs text-muted-foreground">{unavailable}</p> : null}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-0" showOverlay>
          <SheetHeader>
            <SheetTitle>{uiText('musicForPost', { platform })}</SheetTitle>
            <SheetDescription>
              {uiText('the_selected_account_supplies_this_catalog_mu_b1e11c6')}
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
            {catalog ? (
              <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                <span className="text-xs">{uiText('music_for_this_brand_ed6f636')}</span>
                <Switch
                  aria-label={uiText('music_for_this_brand_ed6f636')}
                  checked={catalog.settings.enabled}
                  disabled={disabled || settingsSaving}
                  onCheckedChange={(value) => void saveSettings(value)}
                />
              </div>
            ) : null}
            {catalog && !catalog.settings.enabled ? (
              <p className="text-xs text-muted-foreground">
                {uiText('music_is_disabled_for_this_brand_an_authorize_c10f1aa')}
              </p>
            ) : null}
            {catalog && !catalog.eligibility.eligible ? (
              <div role="status" className="flex flex-col gap-2 text-xs">
                <p>
                  {catalog.eligibility.reason ??
                    uiText('this_account_is_not_eligible_for_music_a98796e')}
                </p>
                <a
                  href="/settings/integrations"
                  className={buttonVariants({ size: 'sm', variant: 'outline' })}
                >
                  {uiText('manage_connections_cadfaac')}
                </a>
              </div>
            ) : null}
            {platform === 'instagram' ? (
              <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
                <TabsList variant="line">
                  <TabsTrigger value="trending">{uiText('trending_5e1a0eb')}</TabsTrigger>
                  <TabsTrigger value="search">{uiText('search_49c266b')}</TabsTrigger>
                </TabsList>
              </Tabs>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium">{uiText('popular_commercial_tracks_451a632')}</p>
                <label htmlFor={regionId} className="flex items-center gap-2 text-xs">
                  {uiText('regionLabel')}
                  <Input
                    id={regionId}
                    aria-label={uiText('music_region_d645c85')}
                    maxLength={2}
                    className="w-16"
                    {...filters.register('countryCode', {
                      onChange: (event) =>
                        filters.setValue('countryCode', String(event.target.value).toUpperCase()),
                    })}
                  />
                </label>
              </div>
            )}
            {platform === 'tiktok' || tab === 'search' ? (
              <Input
                aria-label={
                  platform === 'tiktok'
                    ? uiText('filter_popular_tracks_2b137ec')
                    : uiText('search_music_cbf6f22')
                }
                placeholder={
                  platform === 'tiktok'
                    ? uiText('filter_popular_tracks_2b137ec')
                    : uiText('search_by_song_or_artist_1a60471')
                }
                maxLength={200}
                {...filters.register('query')}
              />
            ) : null}
            {platform === 'tiktok' ? (
              <p className="text-2xs text-muted-foreground">
                {uiText('musicFilterScope', { region: countryCode })}
              </p>
            ) : null}
            {platform === 'tiktok' && !validFilters ? (
              <p role="alert" className="text-xs text-destructive">
                {uiText('enter_a_two_letter_region_code_such_as_us_or__873b557')}
              </p>
            ) : null}
            {error ? (
              <div role="alert" className="flex items-start gap-2 text-xs text-destructive">
                <p className="flex-1">{error}</p>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={uiText('retry_music_catalog_dae0f7f')}
                  onClick={() => setReload((value) => value + 1)}
                >
                  <RefreshCw className="size-3" />
                </Button>
              </div>
            ) : null}
            {loading ? (
              <p
                role="status"
                className="flex items-center gap-2 py-3 text-xs text-muted-foreground"
              >
                <Loader2 className="size-3 animate-spin" aria-hidden />
                {uiText('loading_music_329f2ad')}
              </p>
            ) : !error &&
              catalog?.eligibility.eligible &&
              catalog.settings.enabled &&
              catalog.tracks.length === 0 ? (
              <p role="status" className="py-3 text-xs text-muted-foreground">
                {uiText('no_tracks_found_try_another_search_f2a36ad')}
              </p>
            ) : null}
            {!loading && !error && canChoose ? (
              <ul className="divide-y divide-border" aria-label={uiText('music_tracks_c253324')}>
                {catalog?.tracks.map((track) => (
                  <li key={track.audioId} className="flex min-w-0 items-center gap-2 py-2">
                    <Button
                      variant="ghost"
                      className="h-auto min-w-0 flex-1 justify-start gap-2 py-2"
                      onClick={() => choose(track)}
                      aria-pressed={audio?.audioId === track.audioId}
                    >
                      {track.coverUrl ? (
                        <img
                          src={track.coverUrl}
                          alt=""
                          className="size-9 shrink-0 rounded object-cover"
                        />
                      ) : (
                        <Music2 className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-xs font-medium">{track.title}</span>
                        <span className="block truncate text-2xs text-muted-foreground">
                          {track.artist ?? uiText('unknown_artist_398b9d3')}
                          {audioDurationLabel(track.durationMs)
                            ? ` · ${audioDurationLabel(track.durationMs)}`
                            : ''}
                        </span>
                      </span>
                      {audio?.audioId === track.audioId ? (
                        <Check
                          className="size-3.5 shrink-0"
                          aria-label={uiText('selected_57fd7a0')}
                        />
                      ) : null}
                    </Button>
                    {track.previewUrl ? (
                      <a
                        href={track.previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={uiText('musicPreviewTrack', { title: track.title })}
                        className={buttonVariants({ size: 'icon-xs', variant: 'ghost' })}
                      >
                        <ExternalLink className="size-3" />
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {audio ? (
              <div className="flex flex-col gap-3 border-t border-border pt-3">
                <MusicSummary audio={audio} />
                <SliderField
                  label={uiText('song_volume_ca7718c')}
                  min={minimum}
                  max={100}
                  step={1}
                  value={audio.songVolume}
                  disabled={disabled}
                  onChange={(songVolume) => update({ songVolume }, 'typing')}
                />
                <SliderField
                  label={uiText('original_video_volume_cf29ddc')}
                  min={minimum}
                  max={100}
                  step={1}
                  value={audio.videoVolume}
                  disabled={disabled}
                  onChange={(videoVolume) => update({ videoVolume }, 'typing')}
                />
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => update({ songVolume: 30, videoVolume: 100 })}
                  >
                    {uiText('background_ea2b8a8')}
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => update({ songVolume: 70, videoVolume: 70 })}
                  >
                    {uiText('balanced_5386ea5')}
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => update({ songVolume: 100, videoVolume: minimum })}
                  >
                    {uiText('minimize_original_audio_ebdc428')}
                  </Button>
                </div>
                {platform === 'tiktok' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-2xs text-muted-foreground">
                        {uiText('track_start_seconds_00689cc')}
                      </span>
                      <Input
                        type="number"
                        aria-label={uiText('track_start_in_seconds_23b6d0c')}
                        min={0}
                        step={0.1}
                        disabled={disabled}
                        value={(audio.songStartMs ?? 0) / 1000}
                        onChange={(event) =>
                          update({ songStartMs: Math.round(Number(event.target.value) * 1000) })
                        }
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-2xs text-muted-foreground">
                        {uiText('track_end_seconds_5070235')}
                      </span>
                      <Input
                        type="number"
                        aria-label={uiText('track_end_in_seconds_8994ba5')}
                        min={0.1}
                        step={0.1}
                        disabled={disabled}
                        value={audio.songEndMs === undefined ? '' : audio.songEndMs / 1000}
                        placeholder={uiText('full_video_8d277e3')}
                        onChange={(event) =>
                          update({
                            songEndMs:
                              event.target.value === ''
                                ? undefined
                                : Math.round(Number(event.target.value) * 1000),
                          })
                        }
                      />
                    </div>
                  </div>
                ) : null}
                {mixError ? (
                  <p role="alert" className="text-xs text-destructive">
                    {mixError}
                  </p>
                ) : null}
                <div className="flex items-start justify-between gap-3">
                  <label htmlFor={fallbackId} className="text-xs text-muted-foreground">
                    {uiText('allow_this_post_to_publish_without_music_if_t_98439bf')}
                  </label>
                  <Switch
                    id={fallbackId}
                    aria-label={uiText('allow_publishing_without_unavailable_music_3e7a3bf')}
                    checked={audio.unavailablePolicy === 'publish_without'}
                    disabled={disabled}
                    onCheckedChange={(value) =>
                      update({ unavailablePolicy: value ? 'publish_without' : 'block' })
                    }
                  />
                </div>
                <p className="text-2xs text-muted-foreground">
                  {platform === 'instagram'
                    ? uiText('instagram_does_not_let_us_preview_the_final_m_76a9c9a')
                    : uiText('these_levels_are_applied_when_tiktok_publishe_852eb0e')}
                </p>
              </div>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
