import type { CanvasLibraryContext } from '@continuum/contracts';
import { useReactFlow } from '@xyflow/react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Heart,
  Link2,
  Megaphone,
  MessageSquare,
  Play,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/ToastProvider';
import { cn } from '@/lib/utils';
import { fetchCanvasLibraryContext } from '../library/libraryContextStore';
import { useStudioStore } from '../stores/useStudioStore';
import { resignCanvasNodes } from '../utils/resignCanvasNodes';
import {
  type ReviewItem,
  reviewDrafts,
  reviewHref,
  reviewItems,
  reviewReference,
} from './reviewModel';

const ReviewFeedback = dynamic(() => import('./ReviewFeedback').then((m) => m.ReviewFeedback));
type Selection = { ids: string[]; versions?: string[] };

function collect(selection: Selection) {
  const ids = new Set(selection.ids);
  return reviewItems(useStudioStore.getState().nodes.filter((n) => !ids.size || ids.has(n.id)));
}

export function ReviewDialog({
  brandId,
  roomId,
  selection,
  onClose,
}: {
  brandId?: string;
  roomId?: string;
  selection: Selection;
  onClose: () => void;
}) {
  const t = useTranslations('studio');
  const { show } = useToast();
  const { fitView } = useReactFlow();
  const [initial] = useState(() => collect(selection));
  const [items, setItems] = useState(initial);
  const [picks, setPicks] = useState(
    () =>
      new Set(
        initial
          .filter((i) => i.assetVersionId && selection.versions?.includes(i.assetVersionId))
          .map((i) => i.id),
      ),
  );
  const [onlyPicks, setOnlyPicks] = useState(picks.size > 0);
  const [focus, setFocus] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [context, setContext] = useState<CanvasLibraryContext>();
  const assets = useMemo(
    () => new Map(context?.assets.map((asset) => [asset.id, asset])),
    [context],
  );
  const versions = useMemo(
    () => new Map(context?.versions.map((version) => [version.id, version])),
    [context],
  );
  useEffect(() => {
    if (!brandId || !initial.length) return;
    let disposed = false;
    async function load(brand: string) {
      const refs = initial.filter(
        (item): item is ReviewItem & { assetId: string; assetVersionId: string } =>
          Boolean(item.assetId && item.assetVersionId),
      );
      // Never use cached approval state to enable a batch handoff.
      const result = refs.length
        ? await fetchCanvasLibraryContext(
            brand,
            refs.map((i) => i.assetId),
            refs.map((i) => i.assetVersionId),
          )
        : undefined;
      if (disposed) return;

      const byVersion = new Map(result?.versions.map((version) => [version.id, version]));
      const resolved = initial.map((item) => {
        const v = item.assetVersionId ? byVersion.get(item.assetVersionId) : undefined;
        if (!v || v.assetId !== item.assetId) return item;
        const changed =
          item.storagePath &&
          (item.storagePath !== v.storagePath || (item.bucket && item.bucket !== v.bucket));
        return {
          ...item,
          storagePath: v.storagePath,
          bucket: v.bucket,
          url: changed ? undefined : item.url,
        };
      });
      const missing = resolved.filter((i) => !i.url);
      const nodes = missing.length
        ? await resignCanvasNodes(missing.map(reviewReference), brand)
        : [];
      if (disposed) return;
      const urls = new Map(missing.map((item, i) => [item.id, nodes[i]?.data[item.kind]]));
      setContext(result);
      setItems(
        resolved.map((item) => {
          const url = urls.get(item.id);
          return typeof url === 'string' ? { ...item, url } : item;
        }),
      );
    }
    void load(brandId).catch(() => {
      if (!disposed) setFailed(true);
    });
    return () => {
      disposed = true;
    };
  }, [brandId, initial]);
  const chosen = useMemo(() => items.filter((i) => picks.has(i.id)), [items, picks]);
  const visible = onlyPicks ? chosen : items;
  const index = visible.findIndex((i) => i.id === focus);
  const current = visible[index];
  const asset = current?.assetId ? assets.get(current.assetId) : undefined;
  const version = current?.assetVersionId ? versions.get(current.assetVersionId) : undefined;
  function pinned(item: ReviewItem) {
    const asset = item.assetId && assets.get(item.assetId);
    const version = item.assetVersionId && versions.get(item.assetVersionId);
    return Boolean(
      asset &&
        !asset.deletedAt &&
        version &&
        version.assetId === asset.id &&
        asset.kind === item.kind,
    );
  }
  const ready = !failed && chosen.length > 0 && chosen.every((i) => i.url && pinned(i));
  function toggle(id: string) {
    if (onlyPicks) setFocus(undefined);
    if (picks.size === 1 && picks.has(id)) setOnlyPicks(false);
    setPicks((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  async function copy() {
    if (!roomId) return;
    const share = current ? [current] : chosen;
    const nodeIds = share.length ? share.map((i) => i.nodeId) : selection.ids;
    // A mixed selection can only be shared at node level. Never silently drop unpinned nodes.
    const versions = share.every((i) => i.assetVersionId)
      ? share.flatMap((i) => (i.assetVersionId ? [i.assetVersionId] : []))
      : [];
    try {
      await navigator.clipboard.writeText(
        reviewHref(window.location.href, roomId, nodeIds, versions),
      );
      show({ title: t('reviewCopied'), variant: 'success' });
    } catch {
      show({ title: t('reviewCopyError'), variant: 'error' });
    }
  }
  function stage(target: 'plannerDraft' | 'paidPublisher') {
    const state = useStudioStore.getState();
    const fresh = new Set(collect(selection).map((i) => i.id));
    if (
      !ready ||
      !roomId ||
      !brandId ||
      state.brandId !== brandId ||
      state.activeRoomId !== roomId ||
      chosen.some((i) => !fresh.has(i.id))
    ) {
      show({ title: t('reviewMissing'), variant: 'error' });
      return;
    }
    const added = reviewDrafts(state.nodes, chosen, target);
    if (!added) return;
    state.takeSnapshot();
    state.setNodes([
      ...state.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)),
      ...added.nodes,
    ]);
    state.setEdges([...state.edges, ...added.edges]);
    state.triggerSave();
    onClose();
    requestAnimationFrame(() => void fitView({ nodes: added.nodes, padding: 0.16, duration: 220 }));
  }
  function step(delta: number) {
    setFocus(visible[(index + delta + visible.length) % visible.length]?.id);
  }
  const canCopy = Boolean(roomId && (current || chosen.length || selection.ids.length));
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="flex h-[88dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(1360px,94vw)]"
        onKeyDown={(e) => {
          if (
            !current ||
            e.target instanceof HTMLInputElement ||
            e.target instanceof HTMLTextAreaElement ||
            (e.target instanceof HTMLElement && e.target.isContentEditable)
          )
            return;
          if (
            e.target instanceof HTMLElement &&
            e.target.closest(
              'video,[role=slider],[role=menu],[role=combobox],button[aria-expanded=true]',
            )
          )
            return;
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            step(e.key === 'ArrowRight' ? 1 : -1);
          }
        }}
      >
        <header className="flex flex-wrap items-center gap-3 border-b py-3 pl-5 pr-14">
          <DialogTitle>{t('reviewMode')}</DialogTitle>
          <DialogDescription className="sr-only">{t('reviewHelp')}</DialogDescription>
          {current ? (
            <>
              <Button variant="ghost" onClick={() => setFocus(undefined)}>
                <ArrowLeft />
                {t('reviewGrid')}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('reviewPrev')}
                onClick={() => step(-1)}
              >
                <ArrowLeft />
              </Button>
              <span className="tabular-nums">
                {index + 1} / {visible.length}
              </span>
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('reviewNext')}
                onClick={() => step(1)}
              >
                <ArrowRight />
              </Button>
              <Button
                variant="outline"
                aria-pressed={picks.has(current.id)}
                onClick={() => toggle(current.id)}
              >
                <Heart className={picks.has(current.id) ? 'fill-current' : ''} />
                {t('reviewPick')}
              </Button>
            </>
          ) : (
            <div className="flex items-center gap-1">
              <Button
                variant={onlyPicks ? 'ghost' : 'secondary'}
                onClick={() => setOnlyPicks(false)}
              >
                {t('reviewAll', { count: items.length })}
              </Button>
              <Button
                variant={onlyPicks ? 'secondary' : 'ghost'}
                disabled={!picks.size}
                onClick={() => setOnlyPicks(true)}
              >
                <Heart />
                {t('reviewPicked', { count: picks.size })}
              </Button>
            </div>
          )}
          {canCopy && (
            <Button className="ml-auto" variant="outline" onClick={() => void copy()}>
              <Link2 />
              {t('reviewShare')}
            </Button>
          )}
        </header>
        {selection.versions?.some((id) => !items.some((item) => item.assetVersionId === id)) && (
          <p role="alert" className="px-5 py-2 text-destructive">
            {t('reviewMissing')}
          </p>
        )}
        {current ? (
          brandId && asset && version && current.url && pinned(current) ? (
            <ReviewFeedback
              key={current.id}
              brandId={brandId}
              asset={asset}
              version={version}
              url={current.url}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-4">
              <Preview item={current} expanded />
              <p>{t('reviewPinRequired')}</p>
            </div>
          )
        ) : (
          <div className="min-h-0 flex-1 overflow-auto bg-muted/30 p-5">
            {!visible.length && (
              <p className="m-auto py-16 text-center text-muted-foreground">{t('reviewEmpty')}</p>
            )}
            <div
              className={cn(
                'grid gap-4',
                onlyPicks && visible.length <= 3
                  ? 'md:grid-cols-[repeat(auto-fit,minmax(300px,1fr))]'
                  : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
              )}
            >
              {visible.map((item, i) => {
                const picked = picks.has(item.id);
                const v = item.assetVersionId ? versions.get(item.assetVersionId) : undefined;
                const title = item.title || v?.fileName || t('reviewCreative', { number: i + 1 });
                return (
                  <article key={item.id} className="min-w-0">
                    <button
                      type="button"
                      className={cn(
                        'flex w-full items-center justify-center overflow-hidden rounded-lg bg-muted outline-offset-4',
                        onlyPicks && visible.length <= 3 ? 'h-[min(64dvh,65vw)]' : 'aspect-[4/5]',
                        picked && !onlyPicks && 'ring-2 ring-primary ring-offset-2',
                      )}
                      onClick={() => setFocus(item.id)}
                      aria-label={title}
                    >
                      <Preview item={item} />
                    </button>
                    <div className="mt-2 flex items-center gap-1">
                      <span className="mr-auto min-w-0 truncate text-sm">{title}</span>
                      {v && (
                        <span className="text-xs text-muted-foreground">v{v.versionNumber}</span>
                      )}
                      <Button
                        size="icon"
                        className="size-7"
                        variant="ghost"
                        aria-label={t('reviewFeedback', { title })}
                        onClick={() => setFocus(item.id)}
                      >
                        <MessageSquare />
                      </Button>
                      <Button
                        size="icon"
                        className="size-7"
                        variant="ghost"
                        aria-label={t('reviewPickTitle', { title })}
                        aria-pressed={picked}
                        onClick={() => toggle(item.id)}
                      >
                        <Heart className={picked ? 'fill-current text-primary' : ''} />
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3">
          <p role="status" className="mr-auto text-sm text-muted-foreground">
            {failed
              ? t('reviewLoadFailed')
              : chosen.length && !ready
                ? t('reviewPinRequired')
                : chosen.length
                  ? t('reviewDrafts', { count: chosen.length })
                  : t('reviewHelp')}
          </p>
          <Button
            variant="outline"
            disabled={!roomId || !ready}
            onClick={() => stage('plannerDraft')}
          >
            <CalendarDays />
            {t('reviewPlanner')}
          </Button>
          <Button variant="cta" disabled={!roomId || !ready} onClick={() => stage('paidPublisher')}>
            <Megaphone />
            {t('reviewAds')}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function Preview({ item, expanded = false }: { item: ReviewItem; expanded?: boolean }) {
  const t = useTranslations('studio');
  if (!item.url) return <span className="text-muted-foreground">{t('reviewNoPreview')}</span>;
  if (item.kind === 'image')
    return (
      <img
        src={item.url}
        alt={item.title}
        loading="lazy"
        className="size-full min-h-0 object-contain"
      />
    );
  return (
    <div className="relative size-full min-h-0">
      <video
        src={item.url}
        controls={expanded}
        muted={!expanded}
        playsInline
        preload={expanded ? 'metadata' : 'none'}
        onPointerEnter={(event) => {
          if (!expanded && event.pointerType === 'mouse')
            void event.currentTarget.play().catch(() => {});
        }}
        onPointerLeave={(event) => {
          if (!expanded) event.currentTarget.pause();
        }}
        className="size-full object-contain"
      >
        <track kind="captions" />
      </video>
      {!expanded && <Play className="pointer-events-none absolute inset-0 m-auto" />}
    </div>
  );
}
