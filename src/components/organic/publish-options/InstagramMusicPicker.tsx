'use client';

import {
  INSTAGRAM_MUSIC_DEFAULT_MIX,
  type InstagramMusic,
  type OrganicAudioCatalogResponse,
  type OrganicAudioType,
  type OrganicMusicSettings,
  organicAudioCatalogResponseSchema,
  organicAudioTypeSchema,
  organicMusicSettingsSchema,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { INTEGRATIONS_SETTINGS_HREF } from '@/components/organic/primitives/DraftReviewChrome';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { request } from '@/lib/api/http';

/** Why this post cannot take a song yet, before its account or the catalog is even asked. */
export type MusicBlock = 'unsaved' | 'not_draft' | 'published';

type Props = {
  brandId?: string;
  accountId?: string;
  canSelect: boolean;
  disabled?: boolean;
  blocked?: MusicBlock;
  /** Opens the post's account picker. */
  onChooseAccount?: () => void;
  /** Returns the post to draft, in the words the preview uses for it. */
  moveToDraft?: { label: string; run: () => void };
  value?: InstagramMusic;
  onChange: (audio?: InstagramMusic) => void;
};

function needsReconnect(error: unknown): boolean {
  const payload = (error as { payload?: { error?: unknown } } | null)?.payload;
  return payload?.error === 'music_reconnect_required';
}

export function InstagramMusicPicker({
  brandId,
  accountId,
  canSelect,
  disabled: readOnly,
  blocked,
  onChooseAccount,
  moveToDraft,
  value,
  onChange,
}: Props) {
  const disabled = readOnly || blocked !== undefined;
  const t = useTranslations('organic');
  const [catalog, setCatalog] = useState<OrganicAudioCatalogResponse>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reconnect, setReconnect] = useState(false);
  const [brandEnabled, setBrandEnabled] = useState<boolean>();
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');
  const [audioType, setAudioType] = useState<OrganicAudioType>('music');
  const [index, setIndex] = useState(0);
  const [songVolume, setSongVolume] = useState(
    value?.songVolume ?? INSTAGRAM_MUSIC_DEFAULT_MIX.songVolume,
  );
  const [videoVolume, setVideoVolume] = useState(
    value?.videoVolume ?? INSTAGRAM_MUSIC_DEFAULT_MIX.videoVolume,
  );
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  // Apply an async pick to the latest options only while the same draft is still editable.
  const autoPick = useRef<Props['onChange'] | undefined>(undefined);
  useLayoutEffect(() => {
    autoPick.current = canSelect && !disabled && !value ? onChange : undefined;
  });
  const selected = catalog?.tracks[index];
  const eligible = catalog?.settings.enabled && catalog.eligibility.eligible;
  const musicOff = brandEnabled === false && !catalog;

  // The brand's setting is ours to read, so "music is off" is said before anyone picks a song.
  const readsSetting = canSelect && !disabled && !value && brandEnabled === undefined;
  useEffect(() => {
    if (!readsSetting || !brandId || !accountId) return;
    const controller = new AbortController();
    request<OrganicMusicSettings>({
      path: `/api/organic/audio/settings?${new URLSearchParams({ brandId })}`,
      cache: 'no-store',
      signal: controller.signal,
      schema: organicMusicSettingsSchema,
    }).then(
      (settings) => {
        if (!controller.signal.aborted) setBrandEnabled(settings.enabled);
      },
      // Unknown is not "off": the catalog call reads the setting again and says what is wrong.
      () => {},
    );
    return () => controller.abort();
  }, [readsSetting, brandId, accountId]);

  async function load(q: string, action?: boolean | 'top', type = audioType) {
    if (!brandId || !accountId || disabled || busy) return;
    const controller = new AbortController();
    pending.current?.abort();
    pending.current = controller;
    setBusy(true);
    setError('');
    setReconnect(false);
    setQuery(q);
    setAudioType(type);
    let saving = typeof action === 'boolean';
    try {
      if (saving) {
        await request({
          method: 'PATCH',
          path: '/api/organic/audio/settings',
          body: { brandId, enabled: action },
          schema: organicMusicSettingsSchema,
        });
        if (controller.signal.aborted) return;
        setBrandEnabled(action === true);
        saving = false;
      }
      const params = new URLSearchParams({ brandId, accountId, platform: 'instagram' });
      if (q) params.set('q', q);
      if (type !== 'music') params.set('audioType', type);
      const result = await request<OrganicAudioCatalogResponse>({
        path: '/api/organic/audio/search?' + params,
        cache: 'no-store',
        signal: controller.signal,
        schema: organicAudioCatalogResponseSchema,
      });
      if (controller.signal.aborted) return;
      const top = result.tracks[0];
      if (action === 'top' && result.settings.enabled && result.eligibility.eligible && top) {
        if (autoPick.current) choose(top, autoPick.current);
        return;
      }
      setCatalog(result);
      setIndex(0);
    } catch (e) {
      if (controller.signal.aborted) return;
      if (!saving) setCatalog(undefined);
      setReconnect(!saving && needsReconnect(e));
      setError(
        saving
          ? e && typeof e === 'object' && 'status' in e && e.status === 403
            ? t('musicSettingsForbidden')
            : t('musicSettingsSaveFailed')
          : t(needsReconnect(e) ? 'musicPermissionError' : 'musicCatalogError'),
      );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function choose(track: OrganicAudioCatalogResponse['tracks'][number], apply = onChange) {
    if (!accountId || disabled) return;
    const { audioId, title, artist } = track;
    apply({ accountId, audioId, title, artist, songVolume, videoVolume });
    setCatalog(undefined);
    setTerm('');
  }
  const connectionsLink = (
    <a
      className="self-start underline underline-offset-2"
      href={INTEGRATIONS_SETTINGS_HREF}
      target="_blank"
      rel="noopener noreferrer"
    >
      {t('musicOpenConnections')}
    </a>
  );
  const brandSwitch = (enabled: boolean) => (
    <div className="flex items-center justify-between gap-2">
      {t('music_for_this_brand_ed6f636')}
      <Switch
        aria-label={t('music_for_this_brand_ed6f636')}
        disabled={busy}
        checked={enabled}
        onCheckedChange={(next) => void load(query, next)}
      />
    </div>
  );
  return (
    <div className="flex flex-col gap-2 text-xs">
      {value && (
        <>
          <p className="break-words font-medium">
            {value.title} · {value.artist || t('unknown_artist_398b9d3')}
          </p>
          <p>{t('musicMixSummary', { song: value.songVolume, video: value.videoVolume })}</p>
          <p className="text-muted-foreground">
            {t('the_video_preview_uses_its_original_audio_sel_f7c4a4a')}
          </p>
          {!disabled && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onChange()}
            >
              {t('remove_music_a2b8744')}
            </Button>
          )}
        </>
      )}
      {canSelect && blocked && (
        <>
          <p className="text-muted-foreground">
            {t(
              blocked === 'unsaved'
                ? 'musicSaveFirst'
                : blocked === 'published'
                  ? 'musicPublished'
                  : 'musicDraftOnly',
            )}
          </p>
          {blocked === 'not_draft' && moveToDraft && (
            <Button type="button" size="sm" variant="outline" onClick={moveToDraft.run}>
              {moveToDraft.label}
            </Button>
          )}
        </>
      )}
      {canSelect &&
        !disabled &&
        (!brandId ? (
          <p>{t('musicChooseBrand')}</p>
        ) : !accountId ? (
          <>
            <p>{t('musicChooseAccount')}</p>
            {onChooseAccount && (
              <Button type="button" size="sm" variant="outline" onClick={onChooseAccount}>
                {t('musicChooseAccountAction')}
              </Button>
            )}
          </>
        ) : (
          <>
            {musicOff && (
              <>
                <p>{t('musicOffForBrand')}</p>
                {brandSwitch(false)}
              </>
            )}
            {!musicOff && !value && !catalog && !busy && !error && (
              <Button type="button" size="sm" onClick={() => void load('', 'top', 'music')}>
                {t('useTopTrendingTrack')}
              </Button>
            )}
            {!musicOff && !catalog && !busy && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void load(error ? query : '')}
              >
                {error
                  ? t('retry_music_catalog_dae0f7f')
                  : value
                    ? t('change_music_f534a7b')
                    : t('add_music_611cc9a')}
              </Button>
            )}
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            {reconnect && connectionsLink}
            {busy && <p role="status">{t('loading_music_329f2ad')}</p>}
            {catalog && (
              <>
                {brandSwitch(catalog.settings.enabled)}
                {!catalog.settings.enabled ? (
                  <p>{t('music_is_disabled_for_this_brand_an_authorize_c10f1aa')}</p>
                ) : !eligible ? (
                  <>
                    <p>
                      {t(
                        catalog.eligibility.authMode === 'instagram'
                          ? 'musicReconnectFacebook'
                          : 'musicPermissionError',
                      )}
                    </p>
                    {connectionsLink}
                  </>
                ) : (
                  <>
                    <p className="text-muted-foreground">
                      {t('the_selected_account_supplies_this_catalog_mu_b1e11c6')}
                    </p>
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      size="sm"
                      aria-label={t('musicTypeLabel')}
                      value={audioType}
                      disabled={busy}
                      onValueChange={(next) => {
                        const type = organicAudioTypeSchema.safeParse(next);
                        if (type.success) void load(term.trim(), undefined, type.data);
                      }}
                    >
                      <ToggleGroupItem value="music">{t('musicTypeLicensed')}</ToggleGroupItem>
                      <ToggleGroupItem value="original_sound">
                        {t('musicTypeOriginal')}
                      </ToggleGroupItem>
                    </ToggleGroup>
                    <Input
                      aria-label={t('search_music_cbf6f22')}
                      placeholder={t('search_by_song_or_artist_1a60471')}
                      disabled={busy}
                      maxLength={200}
                      value={term}
                      onChange={(event) => setTerm(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void load(term.trim());
                        }
                      }}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy || !term.trim()}
                        onClick={() => void load(term.trim())}
                      >
                        {t('search_music_cbf6f22')}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setTerm('');
                          void load('');
                        }}
                      >
                        {t('trending_5e1a0eb')}
                      </Button>
                    </div>
                    {!busy &&
                      (selected ? (
                        <>
                          <fieldset
                            aria-label={t('music_tracks_c253324')}
                            className="max-h-36 overflow-y-auto rounded-md border"
                          >
                            {catalog.tracks.map((track, i) => (
                              <button
                                type="button"
                                key={track.audioId}
                                aria-pressed={index === i}
                                className="block w-full break-words px-2 py-1.5 text-left hover:bg-muted aria-pressed:bg-accent"
                                onClick={() => setIndex(i)}
                              >
                                <span className="block font-medium">
                                  {!query && i === 0
                                    ? t('trendingTitle', { title: track.title })
                                    : track.title}
                                </span>
                                <span className="text-muted-foreground">
                                  {track.artist || t('unknown_artist_398b9d3')}
                                </span>
                              </button>
                            ))}
                          </fieldset>
                          {selected.previewUrl && (
                            <a
                              className="break-words underline"
                              href={selected.previewUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {t('musicPreviewTrack', { title: selected.title })}
                            </a>
                          )}
                          <label className="grid gap-1">
                            {t('song_volume_ca7718c')} · {songVolume}
                            <input
                              type="range"
                              min={1}
                              max={100}
                              value={songVolume}
                              onChange={(event) => setSongVolume(Number(event.target.value))}
                            />
                          </label>
                          <label className="grid gap-1">
                            {t('original_video_volume_cf29ddc')} · {videoVolume}
                            <input
                              type="range"
                              min={1}
                              max={100}
                              value={videoVolume}
                              onChange={(event) => setVideoVolume(Number(event.target.value))}
                            />
                          </label>
                          <Button type="button" size="sm" onClick={() => choose(selected)}>
                            {t('use_c36d819')}
                          </Button>
                        </>
                      ) : (
                        <p>{t('no_tracks_found_try_another_search_f2a36ad')}</p>
                      ))}
                  </>
                )}
              </>
            )}
          </>
        ))}
    </div>
  );
}
