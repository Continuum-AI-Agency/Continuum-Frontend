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

function catalogError(error: unknown): string {
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
    return "This account needs permission to use music. Check its connection or reconnect it.";
  }
  return "The music catalog could not be loaded. Your selected track has been kept.";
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
    resolver: zodResolver(filtersSchema),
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
          if (active && !controller.signal.aborted) setError(catalogError(cause));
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
  }, [open, supported, brandId, accountId, platform, tab, query, countryCode, reload]);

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
    } else setMixError("Check the music levels and track segment.");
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
          ? "Only an authorized brand editor can change this setting."
          : "The brand music setting could not be saved.",
      );
    } finally {
      setSettingsSaving(false);
    }
  };
  const unavailable = !supported
    ? "Music is available for Instagram Reels and TikTok videos only."
    : !accountId
      ? "Choose the account for this post before selecting music."
      : !brandId
        ? "Select a brand before choosing music."
        : null;
  const validFilters = filtersSchema.safeParse({ query, countryCode }).success;
  const canChoose =
    !disabled && validFilters && catalog?.settings.enabled && catalog.eligibility.eligible;
  const minimum = platform === 'instagram' ? 1 : 0;

  return (
    <section
      className="flex shrink-0 flex-col gap-2 border-t border-border py-2"
      aria-label={"Music"}
      data-planner-music=""
    >
      <div className="flex min-w-0 items-center gap-2">
        <Music2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="text-xs font-medium">{"Music"}</span>
        {isSaving ? (
          <Loader2
            className="size-3 animate-spin text-muted-foreground"
            aria-label={"Saving music"}
          />
        ) : null}
        <Button
          size="xs"
          variant="ghost"
          className="ml-auto"
          disabled={disabled || Boolean(unavailable)}
          onClick={() => setOpen(true)}
        >
          {audio ? "Change music" : "Add music"}
        </Button>
        {audio && !disabled ? (
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={"Remove music"}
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
            {"The video preview uses its original audio. Selected music is added when the post publishes."}
          </p>
        </>
      ) : null}
      {invalidSelection ? (
        <p role="alert" className="text-xs text-destructive">
          {"The saved music choice is invalid for this post. Choose music again before approval."}
        </p>
      ) : null}
      {needsAttention ? (
        <p role="alert" className="text-xs text-muted-foreground">
          {"The platform may have accepted this post. Verify the publication before retrying."}
        </p>
      ) : null}
      {unavailable ? <p className="text-2xs text-muted-foreground">{unavailable}</p> : null}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-0" showOverlay>
          <SheetHeader>
            <SheetTitle>{(platform === 'instagram' ? 'Music for this Reel' : 'Music for this video')}</SheetTitle>
            <SheetDescription>
              {"The selected account supplies this catalog. Music changes require the post to be approved again."}
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
            {catalog ? (
              <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                <span className="text-xs">{"Music for this brand"}</span>
                <Switch
                  aria-label={"Music for this brand"}
                  checked={catalog.settings.enabled}
                  disabled={disabled || settingsSaving}
                  onCheckedChange={(value) => void saveSettings(value)}
                />
              </div>
            ) : null}
            {catalog && !catalog.settings.enabled ? (
              <p className="text-xs text-muted-foreground">
                {"Music is disabled for this brand. An authorized brand editor can enable it here."}
              </p>
            ) : null}
            {catalog && !catalog.eligibility.eligible ? (
              <div role="status" className="flex flex-col gap-2 text-xs">
                <p>
                  {catalog.eligibility.reason ??
                    "This account is not eligible for music."}
                </p>
                <a
                  href="/settings/integrations"
                  className={buttonVariants({ size: 'sm', variant: 'outline' })}
                >
                  {"Manage connections"}
                </a>
              </div>
            ) : null}
            {platform === 'instagram' ? (
              <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
                <TabsList variant="line">
                  <TabsTrigger value="trending">{"Trending"}</TabsTrigger>
                  <TabsTrigger value="search">{"Search"}</TabsTrigger>
                </TabsList>
              </Tabs>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium">{"Popular commercial tracks"}</p>
                <label htmlFor={regionId} className="flex items-center gap-2 text-xs">
                  Region
                  <Input
                    id={regionId}
                    aria-label={"Music region"}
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
                    ? "Filter popular tracks"
                    : "Search music"
                }
                placeholder={
                  platform === 'tiktok'
                    ? "Filter popular tracks"
                    : "Search by song or artist"
                }
                maxLength={200}
                {...filters.register('query')}
              />
            ) : null}
            {platform === 'tiktok' ? (
              <p className="text-2xs text-muted-foreground">
                {`Filtering the current popular CML tracks for ${countryCode}. This is not a search of TikTok’s full catalog.`}
              </p>
            ) : null}
            {platform === 'tiktok' && !validFilters ? (
              <p role="alert" className="text-xs text-destructive">
                {"Enter a two-letter region code, such as US or MX."}
              </p>
            ) : null}
            {error ? (
              <div role="alert" className="flex items-start gap-2 text-xs text-destructive">
                <p className="flex-1">{error}</p>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={"Retry music catalog"}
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
                Loading music…
              </p>
            ) : !error &&
              catalog?.eligibility.eligible &&
              catalog.settings.enabled &&
              catalog.tracks.length === 0 ? (
              <p role="status" className="py-3 text-xs text-muted-foreground">
                {"No tracks found. Try another search."}
              </p>
            ) : null}
            {!loading && !error && canChoose ? (
              <ul className="divide-y divide-border" aria-label={"Music tracks"}>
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
                          {track.artist ?? "Unknown artist"}
                          {audioDurationLabel(track.durationMs)
                            ? ` · ${audioDurationLabel(track.durationMs)}`
                            : ''}
                        </span>
                      </span>
                      {audio?.audioId === track.audioId ? (
                        <Check
                          className="size-3.5 shrink-0"
                          aria-label={"Selected"}
                        />
                      ) : null}
                    </Button>
                    {track.previewUrl ? (
                      <a
                        href={track.previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Preview ${track.title}`}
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
                  label={"Song volume"}
                  min={minimum}
                  max={100}
                  step={1}
                  value={audio.songVolume}
                  disabled={disabled}
                  onChange={(songVolume) => update({ songVolume }, 'typing')}
                />
                <SliderField
                  label={"Original video volume"}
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
                    {"Background"}
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => update({ songVolume: 70, videoVolume: 70 })}
                  >
                    Balanced
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => update({ songVolume: 100, videoVolume: minimum })}
                  >
                    Minimize original audio
                  </Button>
                </div>
                {platform === 'tiktok' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-2xs text-muted-foreground">
                        {"Track start (seconds)"}
                      </span>
                      <Input
                        type="number"
                        aria-label={"Track start in seconds"}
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
                        {"Track end (seconds)"}
                      </span>
                      <Input
                        type="number"
                        aria-label={"Track end in seconds"}
                        min={0.1}
                        step={0.1}
                        disabled={disabled}
                        value={audio.songEndMs === undefined ? '' : audio.songEndMs / 1000}
                        placeholder={"Full video"}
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
                    {"Allow this post to publish without music if the selected track becomes unavailable."}
                  </label>
                  <Switch
                    id={fallbackId}
                    aria-label={"Allow publishing without unavailable music"}
                    checked={audio.unavailablePolicy === 'publish_without'}
                    disabled={disabled}
                    onCheckedChange={(value) =>
                      update({ unavailablePolicy: value ? 'publish_without' : 'block' })
                    }
                  />
                </div>
                <p className="text-2xs text-muted-foreground">
                  {platform === 'instagram'
                    ? 'Instagram does not let us preview the final mix. These levels are applied when the post goes out.'
                    : 'These levels are applied when TikTok publishes the video.'}
                </p>
              </div>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
