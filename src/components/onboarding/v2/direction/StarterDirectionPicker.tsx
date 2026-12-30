'use client';

import {
  STARTER_REFERENCE_LIMIT,
  type StarterDirection,
  type StarterReferenceChoice,
  type StarterReferences,
} from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Check, ImageOff, Spinner } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useUiErrorSentence } from '@/i18n/errors';
import {
  isOutdatedChoice,
  type StarterDecision,
  starterReferencesQueryKey,
  useStarterReferences,
} from '@/lib/onboarding/starterDirection';
import { cn } from '@/lib/utils';
import { SOURCE_KEYS } from './sourceNames';

/** Enough to choose from at a glance; the rest are one press away. */
const FIRST_PHOTOS = 9;

const STYLE_KEYS = {
  product_closeup: 'starterStyleProduct',
  people: 'starterStylePeople',
  setting: 'starterStyleSetting',
  graphic: 'starterStyleGraphic',
} as const;

export type StarterDirectionPickerProps = {
  brandId: string;
  waiting?: boolean;
  referencesRevision?: string;
  /** The choice so far. Pass a saved one back in and it is restored. */
  value: StarterDirection | null;
  onChange: (value: StarterDirection | null) => void;
  /**
   * The customer confirmed or skipped. Send the decision with `startWithDirection` and let a
   * rejection through: the picker then says what to do about it.
   */
  onDecide: (decision: StarterDecision) => Promise<unknown>;
};

/** Which of their own photos the first posts are made from. Skipping is always possible. */
export function StarterDirectionPicker({
  brandId,
  waiting = false,
  referencesRevision,
  value,
  onChange,
  onDecide,
}: StarterDirectionPickerProps) {
  const t = useTranslations('common');
  const locale = useLocale();
  const errorSentence = useUiErrorSentence();
  const headingId = useId();
  const tUi = useTranslations('onboarding');
  const queryClient = useQueryClient();
  const lastRevision = useRef(referencesRevision ? undefined : referencesRevision);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    if (waiting || lastRevision.current === referencesRevision) return;
    lastRevision.current = referencesRevision;
    setRefreshing(true);
    void queryClient
      .invalidateQueries({ queryKey: starterReferencesQueryKey(brandId) })
      .finally(() => setRefreshing(false));
  }, [brandId, queryClient, referencesRevision, waiting]);
  const [sending, setSending] = useState<'choice' | 'skip' | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const { data, isPending, isFetching, isError, refetch } = useStarterReferences(brandId);

  const needsRefresh =
    referencesRevision !== undefined && lastRevision.current !== referencesRevision;
  const photos = data?.references ?? [];
  const wanted = value?.kind === 'references' ? value.referenceIds : [];
  // A photo that is no longer offered cannot be sent, so it is not counted either.
  const chosen = wanted.filter((id) => photos.some((photo) => photo.id === id));
  const style = value?.kind === 'style' ? value.style : null;
  const styleOffered = data?.styles.some((option) => option.style === style);
  const ready = chosen.length > 0 || Boolean(style && styleOffered);

  const decide = async (kind: 'choice' | 'skip', decision: StarterDecision) => {
    if (waiting || refreshing || needsRefresh) return;
    setSending(kind);
    setFailure(null);
    try {
      await onDecide(decision);
    } catch (error) {
      setFailure(error);
    } finally {
      setSending(null);
    }
  };
  const confirm = () => {
    if (!data) return;
    const directionRevision = data.revision;
    if (chosen.length > 0)
      void decide('choice', {
        direction: { kind: 'references', referenceIds: chosen },
        directionRevision,
      });
    else if (style)
      void decide('choice', { direction: { kind: 'style', style }, directionRevision });
  };

  const unread = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
    (data?.unavailable ?? []).map((source) => t(SOURCE_KEYS[source])),
  );

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div className="space-y-1">
        <h2 id={headingId} className="text-base font-medium text-foreground">
          {t('starterPhotosTitle')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {photos.length > 0 || isPending
            ? t('starterPhotosIntro', { limit: STARTER_REFERENCE_LIMIT })
            : isError
              ? null
              : t('starterPhotosNone')}
        </p>
      </div>

      {isPending ? (
        <div className="space-y-3">
          <p role="status" className="text-sm text-muted-foreground">
            {t('starterPhotosLoading')}
          </p>
          <div aria-hidden="true" className={PHOTO_GRID}>
            {['a', 'b', 'c'].map((key) => (
              <div key={key} className="aspect-square rounded-lg bg-muted/70" />
            ))}
          </div>
        </div>
      ) : null}

      {isError || unread ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          <p role="status">
            {isError ? t('starterPhotosFailed') : t('starterPhotosUnread', { sources: unread })}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={isFetching}
            aria-label={t('starterPhotosReload')}
            onClick={() => void refetch()}
          >
            {t('retry')}
          </Button>
        </div>
      ) : null}

      {photos.length > 0 ? (
        <PhotoGrid
          photos={photos}
          chosen={chosen}
          disabled={sending !== null}
          onChoose={(ids) =>
            onChange(ids.length > 0 ? { kind: 'references', referenceIds: ids } : null)
          }
        />
      ) : data && data.styles.length > 0 ? (
        <StyleChoice
          options={data.styles}
          value={styleOffered ? style : null}
          disabled={sending !== null}
          labelledBy={headingId}
          onChoose={(next) => onChange({ kind: 'style', style: next })}
        />
      ) : null}

      {failure ? (
        <p role="alert" className="text-sm text-foreground">
          {isOutdatedChoice(failure) ? t('starterPhotosOutdated') : errorSentence(failure)}
        </p>
      ) : null}

      {waiting && (
        <p role="status" className="text-sm text-muted-foreground">
          {tUi('m_cc50cce5b7')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {photos.length > 0 || (data && data.styles.length > 0) ? (
          <Button
            disabled={
              waiting || refreshing || needsRefresh || !ready || sending !== null || isFetching
            }
            aria-busy={sending === 'choice'}
            onClick={confirm}
          >
            {sending === 'choice' ? <Busy /> : null}
            {chosen.length > 0
              ? t('starterPhotosUse', { count: chosen.length })
              : t('starterPhotosContinue')}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          disabled={waiting || refreshing || needsRefresh || sending !== null}
          aria-busy={sending === 'skip'}
          onClick={() => void decide('skip', { direction: { kind: 'skipped' } })}
        >
          {sending === 'skip' ? <Busy /> : null}
          {t('starterPhotosSkip')}
        </Button>
      </div>
    </section>
  );
}

const PHOTO_GRID = 'grid grid-cols-2 gap-3 min-[400px]:grid-cols-3';

const Busy = () => (
  <Spinner className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
);

function PhotoGrid({
  photos,
  chosen,
  disabled,
  onChoose,
}: {
  photos: StarterReferenceChoice[];
  chosen: string[];
  disabled: boolean;
  onChoose: (ids: string[]) => void;
}) {
  const t = useTranslations('common');
  const limitId = useId();
  const [expanded, setExpanded] = useState(false);
  const full = chosen.length >= STARTER_REFERENCE_LIMIT;
  // A restored choice is never hidden behind the button.
  const all = expanded || photos.slice(FIRST_PHOTOS).some((photo) => chosen.includes(photo.id));
  const shown = all ? photos : photos.slice(0, FIRST_PHOTOS);
  return (
    <div className="space-y-3">
      <ul aria-label={t('starterPhotosList')} className={PHOTO_GRID}>
        {shown.map((photo) => {
          const selected = chosen.includes(photo.id);
          return (
            <li key={photo.id} className="min-w-0">
              <PhotoTile
                photo={photo}
                selected={selected}
                blocked={full && !selected}
                disabled={disabled}
                limitId={limitId}
                onToggle={() =>
                  onChoose(
                    selected ? chosen.filter((id) => id !== photo.id) : [...chosen, photo.id],
                  )
                }
              />
            </li>
          );
        })}
      </ul>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <p id={limitId} role="status" className="text-sm text-muted-foreground">
          {full
            ? t('starterPhotosFull', { limit: STARTER_REFERENCE_LIMIT })
            : t('starterPhotosCount', { count: chosen.length, limit: STARTER_REFERENCE_LIMIT })}
        </p>
        {all ? null : photos.length > FIRST_PHOTOS ? (
          <Button variant="ghost" size="sm" onClick={() => setExpanded(true)}>
            {t('starterPhotosMore', { count: photos.length - FIRST_PHOTOS })}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function PhotoTile({
  photo,
  selected,
  blocked,
  disabled,
  limitId,
  onToggle,
}: {
  photo: StarterReferenceChoice;
  selected: boolean;
  /** The limit is reached. The tile stays focusable, so the reason can be read. */
  blocked: boolean;
  disabled: boolean;
  limitId: string;
  onToggle: () => void;
}) {
  const t = useTranslations('common');
  const format = useFormatter();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // Nobody can choose a picture they cannot see. One already chosen can still be taken out.
  const unseen = failedUrl === photo.imageUrl;
  const published = photo.publishedAt ? new Date(photo.publishedAt) : null;
  const origin = [
    t(SOURCE_KEYS[photo.source]),
    published && !Number.isNaN(published.getTime())
      ? format.dateTime(published, { dateStyle: 'medium' })
      : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={photo.title ? `${origin}: ${photo.title}` : origin}
      aria-disabled={blocked || undefined}
      aria-describedby={blocked ? limitId : undefined}
      disabled={disabled || (unseen && !selected)}
      onClick={blocked ? undefined : onToggle}
      className="group block w-full rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <span
        className={cn(
          'relative block aspect-square overflow-hidden rounded-lg bg-muted/70 ring-1 ring-border motion-safe:transition-shadow motion-safe:duration-200',
          selected && 'ring-2 ring-foreground',
        )}
      >
        {unseen ? (
          <span className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-xs text-muted-foreground">
            <ImageOff className="size-4" aria-hidden="true" />
            {t('starterPhotoUnseen')}
          </span>
        ) : (
          // biome-ignore lint/performance/noImgElement: a signed address that changes on every read
          <img
            src={photo.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setFailedUrl(photo.imageUrl)}
            className={cn(
              'size-full object-cover motion-safe:transition-opacity motion-safe:duration-200',
              blocked && 'opacity-40',
            )}
          />
        )}
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-foreground text-background motion-safe:transition-transform motion-safe:duration-200',
            selected ? 'scale-100' : 'scale-0',
          )}
        >
          <Check className="size-4" />
        </span>
      </span>
      <span className="mt-1.5 block truncate text-xs text-muted-foreground">{origin}</span>
    </button>
  );
}

function StyleChoice({
  options,
  value,
  disabled,
  labelledBy,
  onChoose,
}: {
  options: StarterReferences['styles'];
  value: StarterReferences['styles'][number]['style'] | null;
  disabled: boolean;
  labelledBy: string;
  onChoose: (style: StarterReferences['styles'][number]['style']) => void;
}) {
  const t = useTranslations('common');
  const id = useId();
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        const option = options.find((candidate) => candidate.style === next);
        if (option) onChoose(option.style);
      }}
    >
      {options.map(({ style, basis }) => (
        <label
          key={style}
          htmlFor={`${id}-${style}`}
          className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2.5 has-data-checked:border-foreground"
        >
          <RadioGroupItem id={`${id}-${style}`} value={style} className="mt-0.5" />
          <span className="min-w-0 space-y-0.5">
            <span className="block text-sm text-foreground">{t(STYLE_KEYS[style])}</span>
            {basis ? (
              <span className="block text-xs break-words text-muted-foreground">
                {t('starterStyleBasis', { words: basis })}
              </span>
            ) : null}
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}
