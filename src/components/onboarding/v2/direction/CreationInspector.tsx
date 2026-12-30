'use client';

import type { StarterProvenance, StarterSlot } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSignedAssetUrls } from '@/lib/ai-studio/elements';
import { FavoriteStar } from './FavoriteStar';
import { SOURCE_KEYS } from './sourceNames';

const CAPTION_BASIS_KEYS = {
  customer: 'starterCaptionCustomer',
  brand_guidance: 'starterCaptionGuidance',
  ai_draft: 'starterCaptionDraft',
} as const;

export type FavoriteControl = {
  active: boolean;
  saving: boolean;
  failed: boolean;
  onToggle: () => void;
};

/** One post at full size, with its caption and the pictures it was really made from. */
export function CreationInspector({
  brandId,
  label,
  imageUrl,
  slot,
  favorite,
}: {
  brandId: string;
  label: string;
  imageUrl: string;
  slot: StarterSlot;
  favorite: FavoriteControl;
}) {
  const t = useTranslations('common');
  return (
    <DialogContent
      data-theme="dark"
      className="dark gap-5 bg-background p-4 text-foreground sm:max-w-5xl sm:p-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-8"
    >
      {/* biome-ignore lint/performance/noImgElement: a signed address, shown as it was made */}
      <img
        src={imageUrl}
        alt={label}
        className="mx-auto max-h-[60dvh] w-auto max-w-full self-start rounded-lg object-contain lg:max-h-[calc(100dvh-7rem)]"
      />
      <div className="space-y-6">
        <DialogHeader className="pr-8">
          <DialogTitle className="text-lg leading-snug">{label}</DialogTitle>
          <DialogDescription>{t('starterCreationNote')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2 max-lg:[&>*]:min-h-11">
            <Button
              variant="outline"
              aria-pressed={favorite.active}
              disabled={favorite.saving}
              aria-busy={favorite.saving}
              onClick={favorite.onToggle}
            >
              <FavoriteStar active={favorite.active} />
              {favorite.active ? t('starterFavoriteSaved') : t('starterFavoriteSave')}
            </Button>
            <a
              href={imageUrl}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: 'ghost' })}
            >
              {t('starterOpenFull')}
            </a>
          </div>
          {favorite.failed ? (
            <p role="alert" className="text-sm">
              {t('starterFavoriteFailed')}
            </p>
          ) : null}
        </div>
        {slot.caption ? (
          <section className="space-y-1.5">
            <h3 className="text-sm font-medium">{t('starterCaptionTitle')}</h3>
            <p className="text-sm leading-relaxed break-words whitespace-pre-line">
              {slot.caption.text}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(CAPTION_BASIS_KEYS[slot.caption.basis])}
            </p>
          </section>
        ) : null}
        {/* A post made before sources were kept says nothing about them. */}
        {slot.provenance ? <Sources brandId={brandId} sources={slot.provenance} /> : null}
      </div>
    </DialogContent>
  );
}

function Sources({ brandId, sources }: { brandId: string; sources: StarterProvenance[] }) {
  const t = useTranslations('common');
  const previews = useSignedAssetUrls(
    brandId,
    sources.flatMap(({ assetId }) => (assetId ? [assetId] : [])),
  );
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{t('starterSourcesTitle')}</h3>
      {sources.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('starterSourcesNone')}</p>
      ) : (
        <ul className="space-y-3">
          {sources.map((source, index) => {
            const name = t(SOURCE_KEYS[source.source]);
            const preview = source.assetId ? previews[source.assetId] : undefined;
            return (
              <li
                key={source.referenceId ?? source.assetId ?? `${source.source}-${index}`}
                className="flex items-start gap-3"
              >
                <span className="size-12 shrink-0 overflow-hidden rounded-md bg-muted/70">
                  {preview ? (
                    // biome-ignore lint/performance/noImgElement: a signed address
                    <img src={preview} alt="" className="size-full object-cover" />
                  ) : null}
                </span>
                <span className="min-w-0 text-sm">
                  <span className="block">{name}</span>
                  {source.title ? (
                    <span className="line-clamp-2 break-words text-muted-foreground">
                      {source.title}
                    </span>
                  ) : null}
                  {source.sourceUrl ? (
                    <a
                      href={source.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t('starterSourceOpenNamed', { source: name })}
                      className="inline-block py-1 underline underline-offset-3"
                    >
                      {t('starterSourceOpen')}
                    </a>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
