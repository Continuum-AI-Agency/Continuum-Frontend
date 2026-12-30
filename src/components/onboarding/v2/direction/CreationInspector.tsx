'use client';

import type {
  EditStarterCaption,
  OnboardingStarterRun,
  StarterProvenance,
  StarterSlot,
} from '@continuum/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useSignedAssetUrls } from '@/lib/ai-studio/elements';
import {
  type StarterCreativeSlot,
  saveStarterCaption,
  starterKitQueryKey,
} from '@/lib/onboarding/starterKit';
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
  runId,
  slotKey,
  label,
  imageUrl,
  slot,
  favorite,
}: {
  brandId: string;
  runId: string;
  slotKey: StarterCreativeSlot;
  label: string;
  imageUrl: string;
  slot: StarterSlot;
  favorite: FavoriteControl;
}) {
  const t = useTranslations('common');
  const onboarding = useTranslations('onboarding');
  const title =
    slot.caption?.basis === 'customer' ? onboarding('xpYourCaption') : t('starterCaptionTitle');
  const client = useQueryClient();
  const queryKey = starterKitQueryKey(brandId);
  const [draft, setDraft] = useState<{ original: string; text: string } | null>(null);
  const save = useMutation({
    mutationFn: (input: EditStarterCaption) => saveStarterCaption(brandId, input),
    onSuccess: async (saved) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData<OnboardingStarterRun>(queryKey, (current) => {
        if (
          !current ||
          current.id !== saved.id ||
          current.slots[slotKey].assetId !== saved.slots[slotKey].assetId
        )
          return current;
        return {
          ...current,
          slots: {
            ...current.slots,
            [slotKey]: { ...current.slots[slotKey], caption: saved.slots[slotKey].caption },
          },
        };
      });
      setDraft(null);
    },
    onError: () => {
      void client.invalidateQueries({ queryKey });
    },
  });
  return (
    <DialogContent
      data-theme="dark"
      className="dark max-h-[92dvh] overflow-y-auto gap-5 bg-background p-4 text-foreground sm:max-w-5xl sm:p-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-8"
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
              disabled={favorite.saving || save.isPending}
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
            <h3 className="text-sm font-medium">{title}</h3>
            {draft ? (
              <>
                <Textarea
                  aria-label={title}
                  maxLength={2200}
                  rows={6}
                  value={draft.text}
                  disabled={save.isPending}
                  onChange={(event) => setDraft({ ...draft, text: event.target.value })}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="rounded-full"
                    disabled={
                      save.isPending || !draft.text.trim() || draft.text.trim() === draft.original
                    }
                    aria-busy={save.isPending}
                    onClick={() => {
                      if (slot.assetId)
                        save.mutate({
                          runId,
                          assetId: slot.assetId,
                          slot: slotKey,
                          previousText: draft.original,
                          text: draft.text.trim(),
                        });
                    }}
                  >
                    {onboarding('xpSaveCaption')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={save.isPending}
                    onClick={() => {
                      setDraft(null);
                      save.reset();
                    }}
                  >
                    {t('cancel')}
                  </Button>
                </div>
                {save.isError && (
                  <p role="alert" className="text-sm">
                    {onboarding('xpCaptionError')}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-sm leading-relaxed break-words whitespace-pre-line">
                  {slot.caption.text}
                </p>
                <p role="status" className="text-xs text-muted-foreground">
                  {save.isSuccess && save.variables.text === slot.caption.text
                    ? onboarding('xpCaptionSaved')
                    : t(CAPTION_BASIS_KEYS[slot.caption.basis])}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-full"
                  disabled={favorite.saving || save.isPending}
                  onClick={() => {
                    if (slot.caption)
                      setDraft({ original: slot.caption.text, text: slot.caption.text });
                  }}
                >
                  {onboarding('xpEditCaption')}
                </Button>
              </>
            )}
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
