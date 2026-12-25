'use client';

import type { CreativePiece } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Workflow } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast-imperative';
import { useRouter } from '@/i18n/navigation';
import { storeLiveAdBrief } from '@/lib/ai-studio/liveAdHandoff';
import { creativesApi } from './api';
import { pieceReference } from './reference';

export function LiveAdCanvasButton({
  brandId,
  piece,
  verdict,
}: {
  brandId: string;
  piece: CreativePiece;
  verdict: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const t = useTranslations('dashboard');
  const open = async () => {
    if (pending) return;
    setPending(true);
    try {
      const result = await creativesApi.canvasSource(brandId, piece.adId, piece.adAccountId);
      if (result.adId !== piece.adId) throw new Error('Ad changed');
      const ref = pieceReference(brandId, piece);
      const url = storeLiveAdBrief({
        ...result,
        brandId,
        token: crypto.randomUUID(),
        createdAt: Date.now(),
        name: ref.name,
        performance: [verdict, ref.figure].filter(Boolean).join(' · '),
        kind: result.source?.kind ?? (piece.format === 'video' ? 'video' : 'image'),
      });
      router.push(url);
    } catch {
      toast.error(t('liveAdFailed'));
    } finally {
      setPending(false);
    }
  };
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={pending}
      aria-busy={pending}
      data-testid="creative-canvas"
      onClick={open}
    >
      <Workflow aria-hidden />
      {t('liveAdOpen')}
    </Button>
  );
}
