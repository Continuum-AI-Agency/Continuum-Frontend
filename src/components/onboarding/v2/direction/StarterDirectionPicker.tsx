'use client';

import {
  STARTER_REFERENCE_LIMIT,
  type StarterDirection,
  type StarterReferenceChoice,
  type StarterReferences,
} from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { type Ref, useEffect, useId, useRef, useState } from 'react';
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
/** Leaves room under the limit to add one. */
const SUGGESTED_PHOTOS = 3;

/** What became of each picture, by address: a new signed link has to be seen again. */
type Pictures = Readonly<Record<string, 'shown' | 'failed'>>;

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

/**
 * Which of their own photos the first posts are made from. A suggestion is only marked: it is
 * neither saved nor sent until the customer confirms it. Going without photos is always possible.
 */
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
  const [pictures, setPictures] = useState<Pictures>({});
  /** Once they pick for themselves, nothing is suggested over it. */
  const [picking, setPicking] = useState(false);
  const suggestionId = useId();
  const gridRef = useRef<HTMLUListElement>(null);
  const { data, isPending, isFetching, isError, refetch } = useStarterReferences(brandId);

  const needsRefresh =
    referencesRevision !== undefined && lastRevision.current !== referencesRevision;
  const photos = data?.references ?? [];
  const wanted = value?.kind === 'references' ? value.referenceIds : [];
  // A photo that is no longer offered, or cannot be seen, is not sent, so it is not counted either.
  const chosenPhotos = wanted.flatMap(
    (id) => photos.find((photo) => photo.id === id && pictures[photo.imageUrl] !== 'failed') ?? [],
  );
  const chosen = chosenPhotos.map((photo) => photo.id);
  const unseenChoice = chosenPhotos.some((photo) => !pictures[photo.imageUrl]);
  const noneSeen =
    photos.length > 0 && photos.every((photo) => pictures[photo.imageUrl] === 'failed');
  const styles = photos.length === 0 || noneSeen ? (data?.styles ?? []) : [];
  const style =
    value?.kind === 'style' && styles.some((option) => option.style === value.style)
      ? value.style
      : null;

  const settled = !waiting && !refreshing && !needsRefresh && !isFetching;
  const suggesting = settled && !picking && chosen.length === 0 && !style;
  const suggestedPhotos = suggesting ? suggestPhotos(photos, pictures) : [];
  const suggested = suggestedPhotos.map((photo) => photo.id);
  const suggestedStyle = suggesting ? (styles.find((option) => option.basis)?.style ?? null) : null;

  const sentIds = chosen.length > 0 ? chosen : suggested;
  const sentStyle = style ?? suggestedStyle;
  /** Exactly what is marked on screen, so the button never sends anything else. */
  const direction: Exclude<StarterDirection, { kind: 'skipped' }> | null =
    sentIds.length > 0
      ? { kind: 'references', referenceIds: sentIds }
      : sentStyle
        ? { kind: 'style', style: sentStyle }
        : null;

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
    if (!data || !direction || unseenChoice) return;
    void decide('choice', { direction, directionRevision: data.revision });
  };
  const adjust = () => {
    setPicking(true);
    onChange({ kind: 'references', referenceIds: suggested });
    // The button that was pressed goes away; the first suggested photo is the first usable tile.
    gridRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  };
  const reload = () => {
    setPictures((all) =>
      Object.fromEntries(Object.entries(all).filter(([, outcome]) => outcome !== 'failed')),
    );
    void refetch();
  };

  const unread = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
    (data?.unavailable ?? []).map((source) => t(SOURCE_KEYS[source])),
  );

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div className={suggested.length > 0 || suggestedStyle ? 'sr-only' : 'space-y-1'}>
        <h2 id={headingId} className="text-base font-medium text-foreground">
          {t('starterPhotosTitle')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {(photos.length > 0 && !noneSeen) || isPending
            ? t('starterPhotosIntro', { limit: STARTER_REFERENCE_LIMIT })
            : isError || noneSeen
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

      {isError || noneSeen || unread ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          <p role="status">
            {isError || noneSeen
              ? t('starterPhotosFailed')
              : t('starterPhotosUnread', { sources: unread })}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={isFetching}
            aria-label={t('starterPhotosReload')}
            onClick={reload}
          >
            {t('retry')}
          </Button>
        </div>
      ) : null}

      {suggested.length > 0 || suggestedStyle ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-muted/40 px-3 py-2.5">
          <p id={suggestionId} className="min-w-0 flex-1 basis-56 text-sm text-foreground">
            {suggested.length > 0
              ? t('starterSuggestionPhotos', {
                  count: suggested.length,
                  source: sharedSource(suggestedPhotos),
                })
              : t('starterSuggestionStyle', { style: suggestedStyle ?? '' })}
          </p>
          {suggested.length > 0 ? (
            <Button variant="outline" size="sm" disabled={sending !== null} onClick={adjust}>
              {t('starterSuggestionAdjust')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {photos.length > 0 ? (
        <PhotoGrid
          ref={gridRef}
          photos={photos}
          pictures={pictures}
          chosen={chosen}
          suggested={suggested}
          disabled={sending !== null}
          onPicture={(url, outcome) => setPictures((all) => ({ ...all, [url]: outcome }))}
          onChoose={(ids) => {
            setPicking(true);
            onChange(ids.length > 0 ? { kind: 'references', referenceIds: ids } : null);
          }}
        />
      ) : null}
      {styles.length > 0 ? (
        <StyleChoice
          options={styles}
          value={style}
          suggested={suggestedStyle}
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
      {settled && unseenChoice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('starterPhotosPending')}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {photos.length > 0 || styles.length > 0 ? (
          <Button
            className={ACTION + ' rounded-full bg-orange-500 text-black hover:bg-orange-400'}
            data-suggested-count={suggested.length || undefined}
            disabled={!settled || !direction || unseenChoice || sending !== null}
            aria-busy={sending === 'choice'}
            aria-describedby={suggested.length > 0 || suggestedStyle ? suggestionId : undefined}
            onClick={confirm}
          >
            {sending === 'choice' ? <Busy /> : null}
            {sentIds.length > 0
              ? t('starterPhotosUse', { count: sentIds.length })
              : t('starterPhotosContinue')}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          className={ACTION}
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
/** These labels say what is made, so they may need two lines on a phone. */
const ACTION = 'h-auto min-h-8 max-w-full py-1.5 whitespace-normal';

/**
 * The first photos the customer can see. Waits for the ones before them, so that a suggestion does
 * not change under their finger.
 */
function suggestPhotos(photos: StarterReferenceChoice[], pictures: Pictures) {
  const seen: StarterReferenceChoice[] = [];
  for (const photo of photos.slice(0, FIRST_PHOTOS)) {
    const outcome = pictures[photo.imageUrl];
    if (!outcome) return [];
    if (outcome === 'shown') seen.push(photo);
    if (seen.length === SUGGESTED_PHOTOS) break;
  }
  return seen;
}

/** Where all of them come from, or `mixed`. */
const sharedSource = (photos: StarterReferenceChoice[]) => {
  const sources = new Set(photos.map((photo) => photo.source));
  const [only] = sources;
  return only && sources.size === 1 ? only : 'mixed';
};

const Suggested = ({ id, className }: { id?: string; className?: string }) => {
  const t = useTranslations('common');
  return (
    <span
      id={id}
      className={cn(
        'rounded-full bg-background/85 px-2 py-0.5 text-xs text-foreground ring-1 ring-border',
        className,
      )}
    >
      {t('starterSuggested')}
    </span>
  );
};

const Busy = () => (
  <Spinner className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
);

function PhotoGrid({
  ref,
  photos,
  pictures,
  chosen,
  suggested,
  disabled,
  onPicture,
  onChoose,
}: {
  ref: Ref<HTMLUListElement>;
  photos: StarterReferenceChoice[];
  pictures: Pictures;
  chosen: string[];
  suggested: string[];
  disabled: boolean;
  onPicture: (url: string, outcome: 'shown' | 'failed') => void;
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
      <ul ref={ref} aria-label={t('starterPhotosList')} className={PHOTO_GRID}>
        {shown.map((photo) => {
          const selected = chosen.includes(photo.id);
          return (
            <li key={photo.id} className="min-w-0">
              <PhotoTile
                photo={photo}
                unseen={pictures[photo.imageUrl] === 'failed'}
                selected={selected}
                suggested={suggested.includes(photo.id)}
                blocked={full && !selected}
                disabled={disabled}
                limitId={limitId}
                onPicture={(outcome) => onPicture(photo.imageUrl, outcome)}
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
      <div
        className={
          suggested.length > 0 && photos.length <= FIRST_PHOTOS
            ? 'sr-only'
            : 'flex min-h-8 flex-wrap items-center justify-between gap-2'
        }
      >
        <p id={limitId} role="status" className="text-sm text-muted-foreground">
          {full
            ? t('starterPhotosFull', { limit: STARTER_REFERENCE_LIMIT })
            : suggested.length > 0
              ? t('starterSuggestionOwn')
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
  unseen,
  selected,
  suggested,
  blocked,
  disabled,
  limitId,
  onPicture,
  onToggle,
}: {
  photo: StarterReferenceChoice;
  /** It did not load. Nobody can choose a picture they cannot see. */
  unseen: boolean;
  selected: boolean;
  suggested: boolean;
  /** The limit is reached. The tile stays focusable, so the reason can be read. */
  blocked: boolean;
  disabled: boolean;
  limitId: string;
  onPicture: (outcome: 'shown' | 'failed') => void;
  onToggle: () => void;
}) {
  const t = useTranslations('common');
  const format = useFormatter();
  const suggestedId = useId();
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
      aria-describedby={blocked ? limitId : suggested ? suggestedId : undefined}
      disabled={disabled || unseen}
      onClick={blocked ? undefined : onToggle}
      className="group block w-full rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
    >
      <span
        className={cn(
          'relative block aspect-square overflow-hidden rounded-lg bg-muted/70 ring-1 ring-border motion-safe:transition-shadow motion-safe:duration-200',
          suggested && 'ring-2 ring-foreground/50',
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
            // A restored choice may be below the fold, and it is only sent once it was seen.
            loading={selected ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={() => onPicture('shown')}
            onError={() => onPicture('failed')}
            className={cn(
              'size-full object-cover motion-safe:transition-opacity motion-safe:duration-200',
              blocked && 'opacity-40',
            )}
          />
        )}
        {suggested ? <Suggested id={suggestedId} className="absolute top-2 left-2" /> : null}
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
  suggested,
  disabled,
  labelledBy,
  onChoose,
}: {
  options: StarterReferences['styles'];
  value: StarterReferences['styles'][number]['style'] | null;
  suggested: StarterReferences['styles'][number]['style'] | null;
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
          {style === suggested ? <Suggested className="ml-auto shrink-0" /> : null}
        </label>
      ))}
    </RadioGroup>
  );
}
