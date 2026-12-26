'use client';

// "Tocar una pieza abre su ficha con métricas y 'Preguntar sobre esto'." The piece's sheet: the
// creative itself (the video plays muted), its 7-day figures, its colour against the wall's
// average, its life bar (with the red zone's Action), and for a video the retention curve over its
// own timeline (F25). "Preguntar sobre esto" points the Live selection at the piece, so the
// composer asks about this ad and nothing else.

import type { CreativePiece, LiveModule, LiveSelectionElement } from '@continuum/contracts';
import { MessageCircleQuestionMark, Sparkles, SquareArrowOutUpRight } from '@/components/icons';
import { FigureValue, TONE_TEXT } from '@/components/live/archetypes/primitives';
import { RetentionView } from '@/components/live/archetypes/renderers/Retention';
import { useLiveSelectionContext } from '@/components/live/ask/context';
import { SelectableMark } from '@/components/live/ask/Selectable';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { askJainaAbout } from '../composer/references';
import { useCreativeMedia, useCreativeRetention } from './api';
import { type CreativesLocale, useCreativesCopy } from './copy';
import { LifeBar } from './LifeBar';
import { LiveAdCanvasButton } from './LiveAdCanvasButton';
import { pieceReference } from './reference';

/** The selection a piece stands for: the ad, by name, with its spend as drawn. */
export function pieceElement(piece: CreativePiece): LiveSelectionElement {
  return {
    kind: 'card',
    label: piece.name,
    key: piece.adId,
    ...(piece.spend.value === null
      ? {}
      : { value: piece.spend.value, unit: piece.spend.currency ?? piece.spend.unit }),
  };
}

const ratioText = (ratio: number | null) =>
  ratio === null ? null : `×${ratio.toFixed(2).replace(/\.?0+$/, '') || '0'}`;

export function CreativeCard({
  piece,
  module,
  brandId,
  locale,
  onClose,
}: {
  piece: CreativePiece | null;
  module: LiveModule;
  brandId: string;
  locale: CreativesLocale;
  onClose(): void;
}) {
  return (
    <Sheet open={piece !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto sm:max-w-md"
        data-testid="creative-card"
      >
        {piece ? (
          <CardBody
            piece={piece}
            module={module}
            brandId={brandId}
            locale={locale}
            onClose={onClose}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function CardBody({
  piece,
  module,
  brandId,
  locale,
  onClose,
}: {
  piece: CreativePiece;
  module: LiveModule;
  brandId: string;
  locale: CreativesLocale;
  onClose(): void;
}) {
  const copy = useCreativesCopy();
  const canAsk = useLiveSelectionContext() !== null;
  const video = piece.format === 'video' && piece.videoId !== null;
  const media = useCreativeMedia(brandId, piece.adId, locale, video);
  const retention = useCreativeRetention(brandId, piece.adId, locale, video);
  const source = media.data?.mediaUrl ?? null;
  const { performance } = piece;
  const verdict =
    performance.tone === 'good'
      ? copy.better
      : performance.tone === 'bad'
        ? copy.worse
        : performance.ratio === null
          ? copy.noMeasure
          : copy.aboutAverage;
  const ratio = ratioText(performance.ratio);
  const comparison = [verdict, ratio && copy.vsAverage(ratio)].filter(Boolean).join(' · ');
  const metrics = [
    piece.spend,
    piece.impressions,
    piece.results,
    piece.costPerResult,
    piece.ctr,
    ...(piece.format === 'video' ? [piece.hookRate, piece.holdRate] : []),
  ];
  return (
    <div className="flex flex-col gap-4 px-4 pb-6">
      <SheetHeader className="px-0 pb-0">
        <SheetTitle className="pr-8 leading-snug">{piece.name}</SheetTitle>
        <SheetDescription>
          {[piece.campaignName, piece.adsetName].filter(Boolean).join(' · ')}
        </SheetDescription>
      </SheetHeader>

      <figure className="relative aspect-square w-full overflow-hidden rounded-md bg-muted">
        {source ? (
          <video
            src={source}
            poster={piece.thumbnailUrl ?? undefined}
            muted
            controls
            playsInline
            className="size-full object-contain"
            data-testid="creative-card-video"
          />
        ) : piece.thumbnailUrl ? (
          // biome-ignore lint/performance/noImgElement: platform CDN URLs, not optimizable assets
          <img src={piece.thumbnailUrl} alt="" className="size-full object-contain" />
        ) : null}
      </figure>

      <div className="flex flex-wrap items-center gap-2">
        {canAsk ? (
          <SelectableMark
            module={module}
            element={pieceElement(piece)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium"
            data-testid="creative-ask"
          >
            <MessageCircleQuestionMark className="size-3.5" aria-hidden />
            {copy.askAbout}
          </SelectableMark>
        ) : null}
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-primary"
          data-testid="creative-ask-jaina"
          onClick={() => {
            askJainaAbout(pieceReference(brandId, piece));
            onClose();
          }}
        >
          <Sparkles className="size-3.5 text-primary" aria-hidden />
          {copy.askJaina}
        </button>
        {piece.permalinkUrl ? (
          <a
            href={piece.permalinkUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:underline"
          >
            <SquareArrowOutUpRight className="size-3.5" aria-hidden />
            {copy.viewOnPlatform}
          </a>
        ) : null}
      </div>

      {canAsk && (
        <LiveAdCanvasButton
          piece={piece}
          brandId={brandId}
          verdict={`${performance.value.label} · ${comparison}`}
        />
      )}
      <section className="flex flex-col gap-2" aria-label={copy.performance}>
        <h4 className="text-xs font-medium text-muted-foreground">{copy.performance}</h4>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs text-muted-foreground">{performance.value.label}</span>
          <FigureValue figure={performance.value} />
        </div>
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="text-muted-foreground">{performance.average.label}</span>
          <FigureValue figure={performance.average} className="font-normal" />
        </div>
        <p
          className={cn('text-xs font-medium', TONE_TEXT[performance.tone])}
          data-testid="creative-verdict"
        >
          {comparison}
        </p>
      </section>

      <section className="flex flex-col gap-2" aria-label={copy.metrics}>
        <h4 className="text-xs font-medium text-muted-foreground">{copy.metrics}</h4>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          {metrics.map((figure) => (
            <div key={figure.label} className="contents">
              <dt className="text-muted-foreground">{figure.label}</dt>
              <dd className="text-right">
                <FigureValue figure={figure} />
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="flex flex-col gap-2" aria-label={copy.life}>
        <h4 className="text-xs font-medium text-muted-foreground">{copy.life}</h4>
        <LifeBar piece={piece} brandId={brandId} locale={locale} />
      </section>

      {video ? (
        <section className="flex flex-col gap-2" aria-label={copy.retention}>
          <h4 className="text-xs font-medium text-muted-foreground">{copy.retention}</h4>
          {retention.data?.status === 'ready' ? (
            <RetentionView module={module} data={retention.data.data} size="M" />
          ) : retention.data ? (
            <p className="text-xs text-muted-foreground">{retention.data.reason}</p>
          ) : retention.isError ? (
            <p className="text-xs text-muted-foreground">{copy.readFailed}</p>
          ) : (
            <p className="text-xs text-muted-foreground">{copy.retentionLoading}</p>
          )}
        </section>
      ) : null}
    </div>
  );
}
