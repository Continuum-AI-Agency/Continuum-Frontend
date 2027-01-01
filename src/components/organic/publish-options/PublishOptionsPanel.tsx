'use client';

import { useLocale, useTranslations } from 'next-intl';

// The planner's Publish tab: what one destination platform does with this post beyond the
// caption — the account's first comment, the video cover, Instagram Reel placement, the AI label
// and TikTok's promotional-content label.
// Every control is gated by PLATFORM_CAPABILITIES, the same table the publisher refuses on,
// so the UI never offers an option the publish would reject.

import {
  captionLooksPromotional,
  PLATFORM_CAPABILITIES,
  type PublishFormat,
  type PublishOptions,
  type PublishOptionsByPlatform,
  type PublishPlatform,
  supportsAiLabel,
} from '@continuum/contracts';
import * as React from 'react';
import { ImageUp, Spinner } from '@/components/icons';
import { resolveDraftMedia } from '@/components/organic/primitives/DraftCardMedia';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { Switch } from '@/components/ui/switch';
import { uploadDraftCreative } from '@/lib/creative-assets/uploadDraftCreative';
import { POST_PLATFORMS } from '@/lib/organic/postPlatforms';
import { cn } from '@/lib/utils';
import { InstagramMusicPicker, type MusicBlock } from './InstagramMusicPicker';
import { formatOffset, withPlatformOptions } from './publishOptionsMap';

export type PublishOptionsChange = (
  next: PublishOptionsByPlatform,
  mode: 'typing' | 'discrete',
) => void;

type Props = {
  draft: OrganicCalendarDraft;
  /** The saved per-platform map — owned by the caller, which may know newer than `draft`. */
  publishOptions: PublishOptionsByPlatform | undefined;
  platform: PublishPlatform;
  format: PublishFormat;
  /** The publish plan found AI-generated media, so the label goes on whatever the user picks. */
  mediaGenerated?: boolean;
  brandId?: string;
  disabled?: boolean;
  optionsSaving?: boolean;
  /** Opens the post's account picker. */
  onChooseAccount?: () => void;
  /** Returns the post to draft; absent when there is no schedule to cancel. */
  moveToDraft?: { label: string; run: () => void };
  onChange: PublishOptionsChange;
};

/** A song belongs to the approved version of a post, so only a saved draft can take one. */
function musicBlockOf(draft: OrganicCalendarDraft): MusicBlock | undefined {
  if (draft.status === 'published') return 'published';
  if (!draft.backendDraftId || draft.status === 'streaming' || draft.status === 'placeholder')
    return 'unsaved';
  return draft.status === 'draft' ? undefined : 'not_draft';
}

const FIRST_COMMENT_MAX = 2200;

function Section({
  title,
  children,
  aside,
}: {
  title: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-xs font-medium text-foreground">{title}</h4>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Unsupported({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-md border border-dashed border-border px-2.5 py-2 text-xs text-muted-foreground">
      {children}
    </p>
  );
}

export function PublishOptionsPanel({
  draft,
  publishOptions,
  platform,
  format,
  mediaGenerated = false,
  brandId,
  disabled: readOnly,
  optionsSaving,
  onChooseAccount,
  moveToDraft,
  onChange,
}: Props) {
  const uiText = useTranslations('organic');
  const disabled = readOnly || optionsSaving;
  const can = PLATFORM_CAPABILITIES[platform].publishOptions;
  const label = POST_PLATFORMS[platform].label;
  const saved = publishOptions?.[platform] ?? {};
  const placementDescriptionId = React.useId();
  const isVideo = format === 'REEL';
  // A story has no comment thread to post into, on any platform.
  const isStory = format === 'STORY';
  const canComment = can.firstComment && !isStory;

  const save = (block: PublishOptions, mode: 'typing' | 'discrete') =>
    onChange(withPlatformOptions(publishOptions, platform, block), mode);

  // Local text so trimming for the wire never eats the space the user just typed.
  const [comment, setComment] = React.useState(saved.firstComment ?? '');
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-seed only when the target changes, not on every save echo
  React.useEffect(() => {
    setComment(saved.firstComment ?? '');
  }, [draft.id, platform]);

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border/70 bg-background/90 p-3">
      <Section
        title={uiText('first_comment_f80a181')}
        aside={
          canComment ? (
            <span className="text-2xs tabular-nums text-muted-foreground">
              {comment.length}/{FIRST_COMMENT_MAX}
            </span>
          ) : undefined
        }
      >
        {canComment ? (
          <>
            <textarea
              aria-label={uiText('first_comment_f80a181')}
              value={comment}
              maxLength={FIRST_COMMENT_MAX}
              disabled={disabled}
              rows={3}
              placeholder={uiText('hashtags_a_link_a_call_to_action_cdc10e2')}
              onChange={(event) => {
                setComment(event.target.value);
                save({ ...saved, firstComment: event.target.value.trim() || undefined }, 'typing');
              }}
              className="w-full resize-y rounded-md border border-input bg-background px-2.5 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
            />
            <p className="text-2xs text-muted-foreground">
              {uiText('posted_from_your_account_right_after_the_post_b5edeb9')}
            </p>
          </>
        ) : (
          <Unsupported>
            {isStory
              ? uiText('a_story_has_no_comments_so_none_is_posted_1f88d6c')
              : uiText('firstCommentUnsupported', { platform: label })}
          </Unsupported>
        )}
      </Section>

      {platform === 'instagram' && (isVideo || saved.audio) && (
        <Section title={uiText('music_6eb00b4')}>
          <InstagramMusicPicker
            key={JSON.stringify([brandId, draft.id, draft.backendDraftId, draft.targetAccountId])}
            accountId={draft.targetAccountId}
            brandId={brandId}
            value={saved.audio}
            disabled={disabled}
            blocked={musicBlockOf(draft)}
            onChooseAccount={onChooseAccount}
            moveToDraft={moveToDraft}
            canSelect={isVideo}
            onChange={(audio) => save({ ...saved, audio }, 'discrete')}
          />
        </Section>
      )}
      {platform === 'tiktok' && isVideo && (
        <Section title={uiText('music_6eb00b4')}>
          <Unsupported>{uiText('musicTikTokApp')}</Unsupported>
        </Section>
      )}
      <Section title={uiText('cover_fa8d845')}>
        {!isVideo ? (
          <Unsupported>{uiText('a_cover_applies_to_video_posts_only_9906730')}</Unsupported>
        ) : can.thumbnailOffset || can.thumbnailUrl ? (
          <CoverPicker
            key={platform}
            draft={draft}
            saved={saved}
            canPickFrame={can.thumbnailOffset}
            canUpload={can.thumbnailUrl}
            brandId={brandId}
            disabled={disabled}
            onPick={(thumbnail) => save({ ...saved, thumbnail }, 'discrete')}
          />
        ) : (
          <Unsupported>{uiText.rich('sentence_b4b6c1bbd88f', { v0: () => label })}</Unsupported>
        )}
      </Section>

      {can.shareToFeed && (isVideo || saved.shareToFeed !== undefined) && !saved.trial ? (
        <Section title={uiText('showOnMainGrid')}>
          {isVideo ? (
            <div className="flex items-start justify-between gap-3">
              <p id={placementDescriptionId} className="text-xs text-muted-foreground">
                {uiText('showOnMainGridDescription')}
              </p>
              <Switch
                aria-label={uiText('showOnMainGrid')}
                aria-describedby={placementDescriptionId}
                checked={saved.shareToFeed ?? true}
                disabled={disabled}
                onCheckedChange={(shareToFeed) => save({ ...saved, shareToFeed }, 'discrete')}
              />
            </div>
          ) : (
            <>
              <Unsupported>{uiText('reelPlacementVideoOnly')}</Unsupported>
              <button
                type="button"
                disabled={disabled}
                onClick={() => save({ ...saved, shareToFeed: undefined }, 'discrete')}
                className="self-start rounded-md px-2 py-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                {uiText('clearReelPlacement')}
              </button>
            </>
          )}
        </Section>
      ) : null}

      {can.trialReel && isVideo ? (
        <TrialReelToggle
          trial={saved.trial}
          disabled={disabled}
          onChange={(trial) => save({ ...saved, trial }, 'discrete')}
        />
      ) : null}

      {supportsAiLabel(platform, format) ? (
        <AiLabelToggle
          platform={label}
          generated={mediaGenerated}
          checked={saved.aiGenerated === true}
          disabled={disabled}
          onCheckedChange={(checked) =>
            save({ ...saved, aiGenerated: checked ? true : undefined }, 'discrete')
          }
        />
      ) : null}

      {can.promotionalLabel ? (
        <PromotionalToggle
          detected={captionLooksPromotional(draft.captionPreview ?? '')}
          choice={saved.promotional}
          disabled={disabled}
          onChange={(promotional) => save({ ...saved, promotional }, 'discrete')}
        />
      ) : null}
    </div>
  );
}

// Each strategy's words come from `trialGraduationStrategy`.
const GRADUATION_STRATEGIES: ReadonlyArray<
  NonNullable<PublishOptions['trial']>['graduationStrategy']
> = ['MANUAL', 'SS_PERFORMANCE'];

function TrialReelToggle({
  trial,
  disabled,
  onChange,
}: {
  trial: PublishOptions['trial'];
  disabled?: boolean;
  onChange: (trial: PublishOptions['trial']) => void;
}) {
  const uiText = useTranslations('organic');
  const descriptionId = React.useId();
  return (
    <Section title={uiText('trial_reel_1cfed77')}>
      <div className="flex items-start justify-between gap-3">
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {uiText('shown_to_non_followers_first_so_you_learn_whe_4733d05')}
        </p>
        <Switch
          aria-label={uiText('trial_reel_1cfed77')}
          aria-describedby={descriptionId}
          checked={trial !== undefined}
          disabled={disabled}
          onCheckedChange={(checked) =>
            onChange(checked ? { graduationStrategy: 'MANUAL' } : undefined)
          }
        />
      </div>
      {trial ? (
        <select
          aria-label={uiText('when_it_reaches_followers_c26110d')}
          value={trial.graduationStrategy}
          disabled={disabled}
          onChange={(event) =>
            onChange({
              graduationStrategy: event.target.value as typeof trial.graduationStrategy,
            })
          }
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          {GRADUATION_STRATEGIES.map((strategy) => (
            <option key={strategy} value={strategy}>
              {uiText('trialGraduationStrategy', { strategy })}
            </option>
          ))}
        </select>
      ) : null}
    </Section>
  );
}

function AiLabelToggle({
  platform,
  generated,
  checked,
  disabled,
  onCheckedChange,
}: {
  platform: string;
  generated: boolean;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const uiText = useTranslations('organic');
  // The switch is NAMED by its section title and DESCRIBED by the sentence. A <label> on
  // the sentence would make the whole sentence its accessible name.
  const descriptionId = React.useId();
  return (
    <Section title={uiText('ai_generated_content_871cd7d')}>
      <div className="flex items-start justify-between gap-3">
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {generated ? uiText('aiLabelAutomatic', { platform }) : uiText('aiLabelManual')}
        </p>
        <Switch
          aria-label={uiText('ai_generated_content_871cd7d')}
          aria-describedby={descriptionId}
          checked={generated || checked}
          disabled={disabled || generated}
          onCheckedChange={onCheckedChange}
        />
      </div>
    </Section>
  );
}

/**
 * TikTok's "Your brand" disclosure. Unset follows the caption (on when it has a price or a phone
 * number, the same rule the publish plan applies); a flip saves the user's own choice, which
 * wins until they hand it back to automatic.
 */
function PromotionalToggle({
  detected,
  choice,
  disabled,
  onChange,
}: {
  detected: boolean;
  choice: boolean | undefined;
  disabled?: boolean;
  onChange: (promotional: boolean | undefined) => void;
}) {
  const uiText = useTranslations('organic');
  const descriptionId = React.useId();
  const description =
    choice === undefined
      ? uiText(detected ? 'promotionalAutoOn' : 'promotionalAutoOff')
      : uiText(choice ? 'promotionalChosenOn' : 'promotionalChosenOff');
  return (
    <Section title={uiText('promotionalContent')}>
      <div className="flex items-start justify-between gap-3">
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {description}
        </p>
        <Switch
          aria-label={uiText('promotionalContent')}
          aria-describedby={descriptionId}
          checked={choice ?? detected}
          disabled={disabled}
          onCheckedChange={onChange}
        />
      </div>
      {detected ? (
        <p role="note" className="text-xs text-amber-600 dark:text-amber-400">
          {uiText('promotionalCaptionWarning')}
        </p>
      ) : null}
      {choice !== undefined ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(undefined)}
          className="self-start rounded-md px-2 py-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          {uiText('promotionalUseAutomatic')}
        </button>
      ) : null}
    </Section>
  );
}

function CoverPicker({
  draft,
  saved,
  canPickFrame,
  canUpload,
  brandId,
  disabled,
  onPick,
}: {
  draft: OrganicCalendarDraft;
  saved: PublishOptions;
  canPickFrame: boolean;
  canUpload: boolean;
  brandId?: string;
  disabled?: boolean;
  onPick: (thumbnail: PublishOptions['thumbnail']) => void;
}) {
  const uiText = useTranslations('organic');
  const uiLocale = useLocale();
  const media = resolveDraftMedia(draft);
  const videoUrl = media?.kind === 'video' ? media.url : null;
  // A re-signed URL is the same video with a new token. Keying on the object (URL minus its
  // query) keeps a token refresh from reloading the element under a user mid-scrub.
  const videoKey = videoUrl ? videoUrl.split('?')[0] : null;
  const srcRef = React.useRef<{ key: string | null; url: string | null }>({ key: null, url: null });
  if (srcRef.current.key !== videoKey) srcRef.current = { key: videoKey, url: videoUrl };
  const videoSrc = srcRef.current.url;
  const videoRef = React.useRef<HTMLVideoElement>(null);
  // Frames can be picked only once THIS video has a finite duration: until then a native
  // range has no real max, and a scrub lands nowhere.
  const [frames, setFrames] = React.useState<
    | { key: string | null; state: 'loading' }
    | { key: string | null; state: 'error' }
    | {
        key: string | null;
        state: 'ready';
        durationMs: number;
      }
  >({ key: videoKey, state: 'loading' });
  const current = frames.key === videoKey ? frames : { key: videoKey, state: 'loading' as const };
  const durationMs = current.state === 'ready' ? current.durationMs : 0;
  const chosen = saved.thumbnail;
  const [offsetMs, setOffsetMs] = React.useState(
    chosen && 'offsetMs' in chosen ? chosen.offsetMs : 0,
  );
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const readDuration = React.useCallback(
    (video: HTMLVideoElement) => {
      const seconds = video.duration;
      if (Number.isFinite(seconds) && seconds > 0) {
        setFrames({ key: videoKey, state: 'ready', durationMs: Math.floor(seconds * 1000) });
      }
    },
    [videoKey],
  );

  // Metadata can arrive before React attaches the listener (a cached video); read it too.
  React.useEffect(() => {
    const video = videoRef.current;
    if (video && video.readyState >= 1) readDuration(video);
  }, [readDuration]);

  const seek = (next: number) => {
    setOffsetMs(next);
    if (videoRef.current) videoRef.current.currentTime = next / 1000;
  };

  const upload = async (file: File | undefined) => {
    if (!file || !brandId) return;
    setUploading(true);
    setUploadError(null);
    const asset = await uploadDraftCreative({ file, brandId });
    setUploading(false);
    if (!asset?.signedUrl) {
      setUploadError(uiText('coverUploadFailed'));
      return;
    }
    onPick({ url: asset.signedUrl });
  };

  const status = !chosen
    ? uiText('defaultPlatformCover')
    : 'offsetMs' in chosen
      ? uiText('frameAtOffset', { offset: formatOffset(chosen.offsetMs, uiLocale) })
      : uiText('uploadedCoverImage');

  return (
    <div className="flex flex-col gap-2">
      <p className="text-2xs text-muted-foreground" data-cover-status>
        {status}
      </p>

      {canPickFrame ? (
        videoSrc ? (
          <div className="flex flex-col gap-2" data-cover-frames={current.state}>
            {/* biome-ignore lint/a11y/useMediaCaption: a silent scrub preview for choosing a frame, never played with sound */}
            <video
              ref={videoRef}
              src={videoSrc}
              muted
              playsInline
              preload="metadata"
              onLoadedMetadata={(event) => {
                readDuration(event.currentTarget);
                event.currentTarget.currentTime = offsetMs / 1000;
              }}
              onDurationChange={(event) => readDuration(event.currentTarget)}
              onError={() => setFrames({ key: videoKey, state: 'error' })}
              className="aspect-[9/16] max-h-56 w-auto self-center rounded-md bg-black object-contain"
            />
            {current.state === 'ready' ? (
              <>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    aria-label={uiText('cover_frame_eb329a6')}
                    min={0}
                    max={durationMs}
                    step={100}
                    value={Math.min(offsetMs, durationMs)}
                    disabled={disabled}
                    onChange={(event) => seek(Number(event.target.value))}
                    className="min-w-0 flex-1 accent-[var(--primary)]"
                  />
                  <span className="w-12 shrink-0 text-right font-mono text-2xs tabular-nums text-muted-foreground">
                    {formatOffset(offsetMs, uiLocale)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick({ offsetMs: Math.min(offsetMs, durationMs) })}
                  className="self-start rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs font-medium transition-colors hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uiText('use_this_frame_d38f959')}
                </button>
              </>
            ) : (
              <p className="text-xs text-muted-foreground" role="status">
                {current.state === 'error'
                  ? uiText('the_video_could_not_be_loaded_so_no_frame_can_a172262')
                  : uiText('loading_the_video_to_pick_a_frame_2e30627')}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {uiText('attach_or_render_the_video_to_pick_a_frame_fr_112488e')}
          </p>
        )
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {canUpload ? (
          <label
            className={cn(
              'inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs font-medium transition-colors hover:bg-muted/60',
              (disabled || uploading || !brandId) && 'pointer-events-none opacity-50',
            )}
          >
            {uploading ? (
              <Spinner className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <ImageUp className="size-3.5" aria-hidden />
            )}
            {uploading ? uiText('uploading_5ce44dd') : uiText('upload_an_image_25d0eba')}
            <input
              type="file"
              accept="image/*"
              aria-label={uiText('upload_cover_image_acb7969')}
              className="sr-only"
              disabled={disabled || uploading || !brandId}
              onChange={(event) => {
                void upload(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </label>
        ) : null}
        {chosen ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(undefined)}
            className="rounded-md px-2 py-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {uiText('use_the_default_cover_8131ed4')}
          </button>
        ) : null}
      </div>

      {chosen && 'url' in chosen ? (
        // biome-ignore lint/performance/noImgElement: a signed storage URL, not an optimisable static asset
        <img
          src={chosen.url}
          alt={uiText('chosen_cover_a1440b0')}
          className="h-24 w-auto self-start rounded-md border border-border object-cover"
          onError={(event) => {
            // The saved link is a 1h upload URL; publish re-signs it, the preview cannot.
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
      {uploadError ? (
        <p role="alert" className="text-xs text-destructive">
          {uploadError}
        </p>
      ) : null}
    </div>
  );
}
