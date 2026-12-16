'use client';

import {
  type InstagramMusic,
  type OrganicAudioCatalogResponse,
  organicAudioCatalogResponseSchema,
  organicMusicSettingsSchema,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { request } from '@/lib/api/http';

type Props = {
  brandId?: string;
  accountId?: string;
  canSelect: boolean;
  disabled?: boolean;
  value?: InstagramMusic;
  onChange: (audio?: InstagramMusic) => void;
};

export function InstagramMusicPicker({
  brandId,
  accountId,
  canSelect,
  disabled,
  value,
  onChange,
}: Props) {
  const t = useTranslations('organic');
  const [catalog, setCatalog] = useState<OrganicAudioCatalogResponse>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [songVolume, setSongVolume] = useState(value?.songVolume ?? 35);
  const [videoVolume, setVideoVolume] = useState(value?.videoVolume ?? 100);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  // Apply an async pick to the latest options only while the same draft is still editable.
  const autoPick = useRef<Props['onChange'] | undefined>(undefined);
  useLayoutEffect(() => {
    autoPick.current = canSelect && !disabled && !value ? onChange : undefined;
  });
  const selected = catalog?.tracks[index];
  const eligible = catalog?.settings.enabled && catalog.eligibility.eligible;

  async function load(q: string, action?: boolean | 'top') {
    if (!brandId || !accountId || disabled || busy) return;
    const controller = new AbortController();
    pending.current?.abort();
    pending.current = controller;
    setBusy(true);
    setError('');
    setQuery(q);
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
        saving = false;
      }
      const params = new URLSearchParams({ brandId, accountId, platform: 'instagram' });
      if (q) params.set('q', q);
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
      setError(
        saving
          ? e && typeof e === 'object' && 'status' in e && e.status === 403
            ? t('musicSettingsForbidden')
            : t('musicSettingsSaveFailed')
          : t('musicCatalogError'),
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
      {canSelect &&
        !disabled &&
        (!brandId ? (
          <p>{t('musicChooseBrand')}</p>
        ) : !accountId ? (
          <p>{t('musicChooseAccount')}</p>
        ) : (
          <>
            {!value && !catalog && !busy && !error && (
              <Button type="button" size="sm" onClick={() => void load('', 'top')}>
                {t('useTopTrendingTrack')}
              </Button>
            )}
            {!catalog && !busy && (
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
            {busy && <p role="status">{t('loading_music_329f2ad')}</p>}
            {catalog && (
              <>
                <div className="flex items-center justify-between gap-2">
                  {t('music_for_this_brand_ed6f636')}
                  <Switch
                    aria-label={t('music_for_this_brand_ed6f636')}
                    disabled={busy}
                    checked={catalog.settings.enabled}
                    onCheckedChange={(enabled) => void load(query, enabled)}
                  />
                </div>
                {!catalog.settings.enabled ? (
                  <p>{t('music_is_disabled_for_this_brand_an_authorize_c10f1aa')}</p>
                ) : !eligible ? (
                  <p>{t('musicPermissionError')}</p>
                ) : (
                  <>
                    <p className="text-muted-foreground">
                      {t('the_selected_account_supplies_this_catalog_mu_b1e11c6')}
                    </p>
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
