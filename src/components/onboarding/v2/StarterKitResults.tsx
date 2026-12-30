'use client';

import {
  type OnboardingStarterRun,
  retryableStarterCreatives,
  STARTER_CREATIVE_SLOTS,
  STARTER_ELEMENT_ROLES,
  type StarterSlotKey,
  starterProgress,
} from '@continuum/contracts';
import { useIsFetching, useMutation, useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ElementCard } from '@/components/ai-studio/elements/ElementCard';
import { Button } from '@/components/ui/button';
import { Dialog, DialogTrigger } from '@/components/ui/dialog';
import {
  elementsQueryKey,
  signedAssetUrlQueryKey,
  useElements,
  useSignedAssetUrls,
} from '@/lib/ai-studio/elements';
import {
  type StarterCreativeSlot,
  saveStarterFavorite,
  starterKitQueryKey,
} from '@/lib/onboarding/starterKit';
import { cn } from '@/lib/utils';
import { CreationInspector } from './direction/CreationInspector';
import { FavoriteStar } from './direction/FavoriteStar';
import { HalftoneReveal } from './direction/HalftoneReveal';

const ElementsPanel = dynamic(() =>
  import('@/components/ai-studio/elements/ElementsPanel').then((module) => module.ElementsPanel),
);

export const SLOT_LABEL_KEY = {
  product: 'm_dd3b86d1ef',
  character: 'm_3aae608baf',
  style: 'm_bc567f33ca',
  setting: 'm_fb449f7183',
  creative_product: 'm_e0f4f87da3',
  creative_brand_awareness: 'm_0b91825e50',
  creative_hybrid: 'm_9785c7de73',
} as const satisfies Record<StarterSlotKey, string>;

type StarterProps = {
  run: OnboardingStarterRun;
  onRetry: (slots: StarterSlotKey[]) => Promise<void>;
};

/** Runs made before posts stood on their own also made four Elements. */
const hasElements = (run: OnboardingStarterRun) =>
  STARTER_ELEMENT_ROLES.some(
    (role) => run.slots[role].status !== 'pending' || run.slots[role].attempts > 0,
  );

function SlotStatus({
  run,
  slotKey,
  onRetry,
  pending = false,
}: StarterProps & {
  slotKey: StarterSlotKey;
  /** Ready, but its image is still on the way. */
  pending?: boolean;
}) {
  const tUi = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const [retrying, setRetrying] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);
  const slot = run.slots[slotKey];
  if (slot.status !== 'failed') {
    return (
      <p className="text-xs text-muted-foreground">
        {slot.status === 'ready' && !pending
          ? tUi('m_dfa1a003bb')
          : pending
            ? tUi('xpLoadingImage')
            : slot.status !== 'running'
              ? tUi('m_0bc8a5b243')
              : slot.quality
                ? tUi('xpStoring')
                : slot.providerReservations.quality > 0 &&
                    slot.providerReservations.quality >= slot.providerReservations.image
                  ? tUi('xpChecking')
                  : slot.providerReservations.image > 0
                    ? tUi('xpRendering')
                    : tUi('xpPlanning')}
      </p>
    );
  }
  const isPost = STARTER_CREATIVE_SLOTS.some((key) => key === slotKey);
  const canRetry = retryableStarterCreatives(run).some((key) => key === slotKey);
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p>
        {canRetry
          ? (slot.error ?? tUi('xpCreationFailed'))
          : tUi(isPost ? 'm_ccac7a3a82' : 'xpCreationFailed')}
      </p>
      {canRetry ? (
        <Button
          variant="outline"
          size="xs"
          disabled={retrying || starterProgress(run).active}
          aria-label={`${tUi('m_042c862e44')}: ${tCommon(SLOT_LABEL_KEY[slotKey])}`}
          onClick={() => {
            setRetrying(true);
            setRetryFailed(false);
            void onRetry([slotKey])
              .catch(() => setRetryFailed(true))
              .finally(() => setRetrying(false));
          }}
        >
          {tUi('m_042c862e44')}
        </Button>
      ) : null}
      {retryFailed ? <p role="alert">{tUi('m_d5a1bd0aee')}</p> : null}
    </div>
  );
}

/**
 * Which of the brand's posts the customer can really see. The Backend calls a post ready once it
 * is stored; here it counts when it also passed the quality check, is signed and has loaded.
 */
export function useStarterCreations(run: OnboardingStarterRun | null | undefined) {
  const queryClient = useQueryClient();
  const brandId = run?.brandId;
  const approved = STARTER_CREATIVE_SLOTS.flatMap((key) => {
    const slot = run?.slots[key];
    return slot?.status === 'ready' && slot.quality && slot.assetId
      ? [{ key, assetId: slot.assetId }]
      : [];
  });
  const urls = useSignedAssetUrls(
    brandId,
    approved.map(({ assetId }) => assetId),
  );
  // Signing that ends without an address changes no address, so it is watched on its own.
  useIsFetching({ queryKey: signedAssetUrlQueryKey(brandId, '').slice(0, -1) });
  const [images, setImages] = useState<Record<string, 'loaded' | 'failed'>>({});
  const [inspecting, setInspecting] = useState<StarterCreativeSlot | null>(null);
  const [first, setFirst] = useState<StarterCreativeSlot | null>(null);

  const posts = Object.fromEntries(
    approved.map(({ key, assetId }) => {
      const url = urls[assetId];
      const signing = queryClient.getQueryState(signedAssetUrlQueryKey(brandId, assetId));
      const unsigned =
        !url &&
        signing?.fetchStatus === 'idle' &&
        (signing.status === 'error' || signing.data === null);
      const state = unsigned ? 'failed' : url ? (images[url] ?? 'loading') : 'loading';
      return [key, { url, state }];
    }),
  ) as Partial<
    Record<StarterCreativeSlot, { url: string | undefined; state: 'loading' | 'loaded' | 'failed' }>
  >;

  const favorite = useMutation({
    mutationFn: async ({
      slot,
    }: {
      key: StarterCreativeSlot;
      slot: StarterCreativeSlot | null;
    }) => {
      if (!brandId) throw new Error('A favorite needs a brand.');
      // An answer already on its way was read before this choice and would undo it on screen.
      await queryClient.cancelQueries({ queryKey: starterKitQueryKey(brandId) });
      return saveStarterFavorite(brandId, slot);
    },
    onSuccess: (saved) => queryClient.setQueryData(starterKitQueryKey(saved.brandId), saved),
  });
  const savedFavorite = run?.favorite ?? null;
  const restored =
    savedFavorite && posts[savedFavorite] && posts[savedFavorite].state !== 'failed'
      ? savedFavorite
      : null;
  return {
    posts,
    inspecting,
    setInspecting,
    ready: Object.values(posts).filter((post) => post.state === 'loaded').length,
    /**
     * The post in the large place: the first one that was there, or the saved favorite on a later
     * visit. It keeps that place, so nothing the customer is looking at moves.
     */
    lead: first ?? restored,
    settle: (key: StarterCreativeSlot, url: string, state: 'loaded' | 'failed') => {
      setImages((current) => ({ ...current, [url]: state }));
      if (state === 'loaded') setFirst((current) => current ?? restored ?? key);
    },
    /** Signs and loads the image again. Nothing is made again and nothing is charged. */
    reload: (key: StarterCreativeSlot) => {
      const post = approved.find((candidate) => candidate.key === key);
      if (!post) return;
      setImages(({ [urls[post.assetId] ?? '']: _failed, ...rest }) => rest);
      void queryClient.invalidateQueries({
        queryKey: signedAssetUrlQueryKey(brandId, post.assetId),
      });
    },
    /** The favorite as stored with the brand. While one is being saved this is still the old one. */
    favorite: savedFavorite,
    favoriteSaving: favorite.isPending,
    /** The post whose change was not saved, so the message shows on that one only. */
    favoriteFailed: favorite.isError ? favorite.variables.key : null,
    toggleFavorite: (key: StarterCreativeSlot) =>
      favorite.mutate({ key, slot: savedFavorite === key ? null : key }),
  };
}
export type StarterCreationsView = ReturnType<typeof useStarterCreations>;

/**
 * The brand's three posts: one large, the others beside it. On phones they are swiped. Every post
 * has its place from the start and comes out of the horizon in it, whatever the others do.
 */
export function StarterCreations({
  run,
  view,
  onRetry,
}: StarterProps & { view: StarterCreationsView }) {
  const tUi = useTranslations('onboarding');
  const lead =
    view.lead ??
    STARTER_CREATIVE_SLOTS.find((key) => run.slots[key].status !== 'failed') ??
    STARTER_CREATIVE_SLOTS[0];
  const order = [lead, ...STARTER_CREATIVE_SLOTS.filter((key) => key !== lead)];
  return (
    <ul
      className="flex items-start gap-4 lg:grid lg:max-w-[84dvh] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-5"
      aria-label={tUi('xpCreationsTitle')}
    >
      {order.map((key) => (
        <Creation
          key={key}
          slotKey={key}
          lead={key === lead}
          run={run}
          view={view}
          onRetry={onRetry}
        />
      ))}
    </ul>
  );
}

function Creation({
  slotKey,
  lead,
  run,
  view,
  onRetry,
}: StarterProps & { slotKey: StarterCreativeSlot; lead: boolean; view: StarterCreationsView }) {
  const tUi = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const post = view.posts[slotKey];
  const url = post?.url;
  const label = tCommon(SLOT_LABEL_KEY[slotKey]);
  const loaded = post?.state === 'loaded';
  return (
    <li
      className={cn(
        'shrink-0 snap-start space-y-2 lg:w-auto lg:min-w-0',
        lead ? 'w-[78vw] max-w-md lg:row-span-2 lg:max-w-none' : 'w-[56vw] max-w-72 lg:max-w-none',
      )}
    >
      <div
        className={cn(
          'aspect-square overflow-hidden rounded-lg border motion-safe:transition-colors motion-safe:duration-300',
          loaded ? 'border-transparent' : 'border-border',
        )}
      >
        {post && url && post.state !== 'failed' ? (
          <Dialog
            open={view.inspecting === slotKey}
            onOpenChange={(open) => view.setInspecting(open ? slotKey : null)}
          >
            <HalftoneReveal shown={loaded}>
              <DialogTrigger
                disabled={!loaded}
                aria-label={tCommon('starterCreationOpen', { name: label })}
                className="block size-full cursor-zoom-in rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
              >
                {/* biome-ignore lint/performance/noImgElement: a signed address */}
                <img
                  src={url}
                  alt={label}
                  onLoad={() => view.settle(slotKey, url, 'loaded')}
                  onError={() => view.settle(slotKey, url, 'failed')}
                  className="size-full object-contain"
                />
              </DialogTrigger>
            </HalftoneReveal>
            <CreationInspector
              key={run.slots[slotKey].assetId}
              runId={run.id}
              slotKey={slotKey}
              brandId={run.brandId}
              label={label}
              imageUrl={url}
              slot={run.slots[slotKey]}
              favorite={{
                active: view.favorite === slotKey,
                saving: view.favoriteSaving,
                failed: view.favoriteFailed === slotKey,
                onToggle: () => view.toggleFavorite(slotKey),
              }}
            />
          </Dialog>
        ) : run.slots[slotKey].status !== 'failed' && post?.state !== 'failed' ? (
          <ConceptPrint slotKey={slotKey} lead={lead} />
        ) : null}
      </div>
      <p
        className={cn(
          'flex items-center gap-1.5 font-medium text-foreground',
          lead ? 'text-base' : 'text-sm',
        )}
      >
        {label}
        {view.favorite === slotKey ? (
          <>
            <FavoriteStar active />
            <span className="sr-only">{tCommon('starterFavoriteSaved')}</span>
          </>
        ) : null}
      </p>
      {post?.state === 'failed' ? (
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>{tUi('xpImageFailed')}</p>
          <Button
            variant="outline"
            size="xs"
            aria-label={tUi('xpImageReload', { name: label })}
            onClick={() => view.reload(slotKey)}
          >
            {tUi('m_042c862e44')}
          </Button>
        </div>
      ) : (
        <SlotStatus
          run={run}
          slotKey={slotKey}
          onRetry={onRetry}
          pending={post?.state === 'loading'}
        />
      )}
    </li>
  );
}

export function StarterKitResults({ run, onRetry }: StarterProps) {
  const tUi = useTranslations('onboarding');
  const { total, active } = starterProgress(run);
  const view = useStarterCreations(run);
  return (
    <section className="space-y-5" aria-label={tUi('m_6f7f2ab27b')}>
      <div>
        <p role="status" className="text-sm">
          {tUi('xpCreationsReady', { ready: view.ready, total })}
        </p>
        {active ? (
          <p className="mt-1 text-xs text-muted-foreground">{tUi('m_2819adf0d1')}</p>
        ) : null}
      </div>
      <div className="overflow-x-auto overscroll-x-contain max-lg:snap-x lg:overflow-visible">
        <StarterCreations run={run} view={view} onRetry={onRetry} />
      </div>
      {hasElements(run) ? <StarterElements run={run} onRetry={onRetry} /> : null}
    </section>
  );
}

function StarterElements({ run, onRetry }: StarterProps) {
  const tUi = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const [selected, setSelected] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { elements } = useElements(run.brandId);
  const readyElements = STARTER_ELEMENT_ROLES.map((role) =>
    run.slots[role].status === 'ready' ? run.slots[role].elementId : '',
  ).join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: another finished Element is what makes the list stale.
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: elementsQueryKey(run.brandId) });
  }, [queryClient, run.brandId, readyElements]);
  const urls = useSignedAssetUrls(
    run.brandId,
    STARTER_ELEMENT_ROLES.flatMap((role) => {
      const { status, assetId } = run.slots[role];
      return status === 'ready' && assetId ? [assetId] : [];
    }),
  );
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {STARTER_ELEMENT_ROLES.map((role) => {
          const slot = run.slots[role];
          const element =
            slot.status === 'ready'
              ? elements.find((candidate) => candidate.id === slot.elementId)
              : undefined;
          return (
            <div key={role} className="space-y-2">
              <h2 className="text-xs font-medium">{tCommon(SLOT_LABEL_KEY[role])}</h2>
              {element ? (
                <ElementCard
                  element={element}
                  previewUrl={slot.assetId ? urls[slot.assetId] : undefined}
                  onSelect={setSelected}
                />
              ) : (
                <div className="aspect-video bg-muted/50" />
              )}
              {slot.source === 'concept' ? (
                <p className="text-xs">{tUi('m_dd6709ec09')}</p>
              ) : role === 'character' && element ? (
                <p className="text-xs">{tUi('m_fd3f46bce1')}</p>
              ) : null}
              <SlotStatus run={run} slotKey={role} onRetry={onRetry} />
            </div>
          );
        })}
      </div>
      {selected ? (
        <ElementsPanel
          open
          brandId={run.brandId}
          initialElementId={selected}
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        />
      ) : null}
    </>
  );
}

const IDEAS = {
  creative_product: 'xpIdeaOffer',
  creative_brand_awareness: 'xpIdeaBrand',
  creative_hybrid: 'xpIdeaStory',
} as const;

/** A print of the brief, never a stand-in photo. The actual image replaces it in place. */
function ConceptPrint({ slotKey, lead }: { slotKey: StarterCreativeSlot; lead: boolean }) {
  const t = useTranslations('onboarding');
  const anchor =
    slotKey === 'creative_product'
      ? '22% 95%'
      : slotKey === 'creative_brand_awareness'
        ? '85% 20%'
        : '15% 15%';
  return (
    <div className="relative flex size-full items-end overflow-hidden bg-foreground/[.035] p-4 lg:p-[8%]">
      <div
        aria-hidden
        className="absolute inset-0 text-foreground/35 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
        style={{
          backgroundImage: 'radial-gradient(currentColor 1px, transparent 1.25px)',
          backgroundSize: lead ? '6px 6px' : '4px 4px',
          maskImage:
            'radial-gradient(ellipse at ' +
            anchor +
            ', transparent 0% 24%, black 44%, transparent 70%)',
        }}
      />
      <p
        className={cn(
          'relative max-w-[14ch] text-balance leading-tight font-medium tracking-tight',
          lead ? 'text-2xl lg:text-4xl' : 'text-base lg:text-lg',
        )}
      >
        {t(IDEAS[slotKey])}
      </p>
    </div>
  );
}
