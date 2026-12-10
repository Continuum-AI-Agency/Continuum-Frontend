'use client';

import {
  type PublishOptions,
  youtubePrivacyStatusSchema,
  youtubePublishOptionsSchema,
  youtubeTitleFromCaption,
} from '@continuum/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

export function YouTubeOptions({
  saved,
  caption,
  generated,
  disabled,
  onChange,
}: {
  saved: PublishOptions;
  caption: string;
  generated: boolean;
  disabled?: boolean;
  onChange: (options: PublishOptions, mode: 'typing' | 'discrete') => void;
}) {
  const text = useTranslations('organic');
  const id = useId();
  const form = useForm({
    resolver: zodResolver(youtubePublishOptionsSchema),
    defaultValues: {
      title: saved.title,
      privacyStatus: saved.privacyStatus ?? 'public',
      selfDeclaredMadeForKids: saved.selfDeclaredMadeForKids ?? false,
      containsSyntheticMedia: generated || saved.containsSyntheticMedia === true,
    },
  });
  const values = form.watch();
  const save = (patch: Partial<PublishOptions>, mode: 'typing' | 'discrete') => {
    const next = { ...form.getValues(), ...patch };
    form.reset(next);
    const parsed = youtubePublishOptionsSchema.safeParse({
      ...next,
      title: next.title?.trim() || undefined,
    });
    if (!parsed.success) return;
    onChange({ ...saved, ...parsed.data }, mode);
  };
  return (
    <section className="flex flex-col gap-4" aria-label={text('youtubeSettings')}>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-title`} className="text-xs font-medium">
          {text('youtubeTitle')}
        </label>
        <Input
          id={`${id}-title`}
          value={values.title ?? ''}
          maxLength={100}
          placeholder={youtubeTitleFromCaption(caption)}
          disabled={disabled}
          onChange={(event) =>
            save({ title: event.target.value.replace(/[<>]/g, '') || undefined }, 'typing')
          }
          aria-describedby={`${id}-title-help`}
        />
        <p id={`${id}-title-help`} className="text-xs text-muted-foreground">
          {text('youtubeTitleHelp')}
        </p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-privacy`} className="text-xs font-medium">
          {text('youtubeVisibility')}
        </label>
        <Select
          value={values.privacyStatus}
          disabled={disabled}
          onValueChange={(value) => {
            const parsed = youtubePrivacyStatusSchema.safeParse(value);
            if (parsed.success) save({ privacyStatus: parsed.data }, 'discrete');
          }}
        >
          <SelectTrigger id={`${id}-privacy`} aria-label={text('youtubeVisibility')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {youtubePrivacyStatusSchema.options.map((value) => (
              <SelectItem key={value} value={value}>
                {text(`youtubePrivacy${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <label htmlFor={`${id}-kids`} className="text-xs font-medium">
            {text('youtubeMadeForKids')}
          </label>
          <p className="text-xs text-muted-foreground">{text('youtubeAudienceHelp')}</p>
        </div>
        <Switch
          id={`${id}-kids`}
          aria-label={text('youtubeMadeForKids')}
          checked={values.selfDeclaredMadeForKids ?? false}
          disabled={disabled}
          onCheckedChange={(checked) => save({ selfDeclaredMadeForKids: checked }, 'discrete')}
        />
      </div>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <label htmlFor={`${id}-synthetic`} className="text-xs font-medium">
            {text('youtubeSyntheticMedia')}
          </label>
          <p className="text-xs text-muted-foreground">
            {text(generated ? 'youtubeSyntheticRequired' : 'youtubeSyntheticHelp')}
          </p>
        </div>
        <Switch
          id={`${id}-synthetic`}
          aria-label={text('youtubeSyntheticMedia')}
          checked={generated || values.containsSyntheticMedia === true}
          disabled={disabled || generated}
          onCheckedChange={(checked) => save({ containsSyntheticMedia: checked }, 'discrete')}
        />
      </div>
    </section>
  );
}
