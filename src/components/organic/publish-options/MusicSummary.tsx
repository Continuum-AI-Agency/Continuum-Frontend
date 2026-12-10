import { type OrganicAudioSelection, PUBLISH_PLATFORM_LABELS } from '@continuum/contracts';
import { Music2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Pill, PillIndicator } from '@/components/kibo-ui/pill';
import type { OrganicCalendarDraft } from '@/components/organic/primitives/types';
import { groupMemberDrafts } from '@/lib/organic/groupDraft';
import { isPostPlatform } from '@/lib/organic/postPlatforms';
import { cn } from '@/lib/utils';

export function MusicSummary({
  audio,
  compact = false,
}: {
  audio: OrganicAudioSelection;
  compact?: boolean;
}) {
  const uiText = useTranslations('organic');
  const title = `${audio.title}${audio.artist ? ` — ${audio.artist}` : ''}`;
  return compact ? (
    <Pill variant="outline" className="max-w-full" title={title} data-music-summary="">
      <Music2 className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{audio.title}</span>
    </Pill>
  ) : (
    <div data-music-summary="" className="flex min-w-0 items-start gap-2 text-xs">
      <Music2 className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="truncate font-medium">{title}</p>
        <p className="text-muted-foreground">
          {uiText('musicMixSummary', { song: audio.songVolume, video: audio.videoVolume })}
        </p>
        {audio.songStartMs !== undefined || audio.songEndMs !== undefined ? (
          <p className="text-muted-foreground">
            {audio.songEndMs === undefined
              ? uiText('musicSegmentStart', { start: (audio.songStartMs ?? 0) / 1000 })
              : uiText('musicSegmentWithEnd', {
                  start: (audio.songStartMs ?? 0) / 1000,
                  end: audio.songEndMs / 1000,
                })}
          </p>
        ) : null}
        {audio.unavailablePolicy === 'publish_without' ? (
          <p className="text-muted-foreground">{uiText('musicUnavailableFallback')}</p>
        ) : null}
      </div>
    </div>
  );
}

export function DraftMusicSummary({
  draft,
  compact = false,
  className,
}: {
  draft: OrganicCalendarDraft;
  compact?: boolean;
  className?: string;
}) {
  const uiText = useTranslations('organic');
  const seen = new Set<string>();
  const members = groupMemberDrafts(draft);
  const selections = members.flatMap((row) => {
    const platform =
      row.groupMembers?.find((member) => member.backendDraftId === row.backendDraftId)?.platform ??
      row.platforms[0];
    if (!isPostPlatform(platform)) return [];
    const identity = `${row.id}:${platform}`;
    if (seen.has(identity)) return [];
    seen.add(identity);
    const audio = row.publishOptions?.[platform]?.audio;
    return audio
      ? [{ rowId: row.id, platform, audio, needsAttention: row.musicNeedsAttention }]
      : [];
  });
  if (!selections.length) return null;
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      {selections.map(({ rowId, platform, audio, needsAttention }) => (
        <div
          key={`${rowId}:${platform}`}
          className="min-w-0"
          title={PUBLISH_PLATFORM_LABELS[platform]}
        >
          {!compact && members.length > 1 ? (
            <p className="mb-1 text-2xs font-medium">{PUBLISH_PLATFORM_LABELS[platform]}</p>
          ) : null}
          <MusicSummary audio={audio} compact={compact} />
          {needsAttention ? (
            <Pill variant="outline" className="mt-1">
              <PillIndicator variant="warning" />
              {uiText('musicVerificationRequired')}
            </Pill>
          ) : null}
        </div>
      ))}
    </div>
  );
}
