'use client';

import { useReactFlow } from '@xyflow/react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useState } from 'react';
import { X } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { type LiveAdBrief, readLiveAdBrief } from '@/lib/ai-studio/liveAdHandoff';
import { useCanvasRun, useCanvasRunStore } from '../hooks/useCanvasRun';
import { useStudioStore } from '../stores/useStudioStore';
import type { StudioNode } from '../types';
import { buildLiveDrafts, draftsStillWired, liveSourceItem } from '../utils/liveAdDrafts';
import { readNodeAssetRef } from '../utils/nodeAssetRef';

type Props = {
  brandId?: string;
  roomId?: string;
  ready: boolean;
  onReview: (ids: string[]) => void;
};

// Without a Live handoff there are no subscriptions to run or graph state.
export function LiveAdHandoff({ brandId, roomId, ready, onReview }: Props) {
  const token = useSearchParams()?.get('liveAd');
  const [brief, setBrief] = useState<LiveAdBrief | null>(null);
  useEffect(() => {
    setBrief(token && brandId ? readLiveAdBrief(brandId, token) : null);
  }, [brandId, token]);
  if (
    !ready ||
    !roomId ||
    !brief ||
    brief.token !== token ||
    brief.brandId !== brandId ||
    (brief.source && brief.source.roomId !== roomId)
  )
    return null;
  return (
    <DraftPanel
      key={token + roomId}
      brief={brief}
      roomId={roomId}
      onReview={onReview}
      onClose={() => setBrief(null)}
    />
  );
}

function DraftPanel({
  brief,
  roomId,
  onReview,
  onClose,
}: {
  brief: LiveAdBrief;
  roomId: string;
  onReview: Props['onReview'];
  onClose: () => void;
}) {
  const t = useTranslations('studio');
  const inputId = useId();
  const { fitView } = useReactFlow();
  const { start, run } = useCanvasRun();
  const confirming = useCanvasRunStore((s) => Boolean(s.confirmation));
  const [text, setText] = useState('');
  const [reference, setReference] = useState<StudioNode | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [changed, setChanged] = useState(false);
  const sourceNode = useStudioStore((state) =>
    brief.source ? state.nodes.find((n) => n.id === brief.source?.nodeId) : undefined,
  );
  const hasReference = useMemo(
    () => Boolean(liveSourceItem(brief.source, sourceNode)),
    [brief.source, sourceNode],
  );
  const outputs = useStudioStore(
    (state) =>
      ids.filter((id) => readNodeAssetRef(state.nodes.find((n) => n.id === id)?.data)?.versionId)
        .length,
  );
  const add = () => {
    const state = useStudioStore.getState();
    if (state.brandId !== brief.brandId || state.activeRoomId !== roomId) return setChanged(true);
    const prompt = (direction: string) => [text.trim(), direction].filter(Boolean).join('\n');
    const result = buildLiveDrafts(
      brief,
      [prompt(t('liveAdHook')), prompt(t('liveAdProduct')), prompt(t('liveAdDetail'))],
      state.nodes,
      state.edges,
      hasReference,
    );
    if (!result) return setChanged(true);
    state.takeSnapshot();
    state.setNodes([
      ...state.nodes.map((node) => (node.selected ? { ...node, selected: false } : node)),
      ...(result.reference ? [result.reference] : []),
      ...result.drafts,
    ]);
    state.setEdges([...state.edges, ...result.edges]);
    state.triggerSave();
    setReference(result.reference);
    setIds(result.drafts.map((n) => n.id));
    requestAnimationFrame(() => {
      void fitView({
        nodes: result.reference ? [result.reference, ...result.drafts] : result.drafts,
        padding: 0.2,
        maxZoom: 1,
      });
    });
  };
  const generate = async () => {
    const state = useStudioStore.getState();
    const runtime = useCanvasRunStore.getState().runtime;
    if (
      runtime?.brandProfileId !== brief.brandId ||
      runtime.roomId !== roomId ||
      !draftsStillWired(ids, reference, state.nodes, state.edges)
    )
      return setChanged(true);
    setPending(true);
    try {
      const remaining = ids.filter(
        (id) => !readNodeAssetRef(state.nodes.find((n) => n.id === id)?.data)?.versionId,
      );
      if (remaining.length) await start({ nodeIds: remaining });
    } finally {
      setPending(false);
    }
  };
  return (
    <aside
      aria-label={t('liveAdTitle')}
      className="absolute right-4 top-16 z-20 flex max-h-[70vh] w-80 max-w-[calc(100%-2rem)] flex-col gap-3 overflow-auto rounded-xl border bg-popover p-4 text-sm text-popover-foreground shadow-md"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">{t('liveAdTitle')}</h2>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          onClick={onClose}
          aria-label={t('liveAdClose')}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="space-y-1">
        <p className="line-clamp-2 font-medium">{brief.name}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">{brief.performance}</p>
      </div>
      {changed ? (
        <p role="alert">{t('liveAdChanged')}</p>
      ) : ids.length ? (
        <>
          <p className="text-xs text-muted-foreground">{t('liveAdNext')}</p>
          {outputs < ids.length && (
            <Button
              type="button"
              size="sm"
              disabled={pending || confirming || run?.live}
              onClick={generate}
            >
              {t('liveAdRun')}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant={outputs ? 'default' : 'outline'}
            disabled={!outputs || run?.live}
            onClick={() => {
              onReview(ids);
              onClose();
            }}
          >
            {t('liveAdReview')}
          </Button>
        </>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {hasReference ? t('liveAdSource') : t('liveAdMissing')}
          </p>
          <Label htmlFor={inputId}>{t('liveAdBrief')}</Label>
          <Textarea
            id={inputId}
            maxLength={1600}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button size="sm" type="button" onClick={add} disabled={!hasReference && !text.trim()}>
            {t('liveAdDraft')}
          </Button>
        </>
      )}
    </aside>
  );
}
