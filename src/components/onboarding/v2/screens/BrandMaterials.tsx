'use client';

// The optional ways to strengthen a brand, kept beside the current question.

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useOnboarding } from '@/components/onboarding/providers/OnboardingContext';
import { starterReferencesQueryKey } from '@/lib/onboarding/starterDirection';
import { CatalogScreen } from './CatalogScreen';
import { ConnectAccounts, MaterialRow } from './ConnectAccounts';
import { DocumentsScreen } from './DocumentsScreen';
import { InvitesScreen } from './InvitesScreen';
import { MATERIAL_REVEAL } from './materialSheet';

type Panel = 'files' | 'products';

type BrandMaterialsProps = {
  /** Files given with the first answer. They upload as soon as this mounts. */
  initialFiles: File[];
  onInitialFilesTaken: () => void;
  /** A design system is being read; going in now would miss it. */
  onDesignSystemBusyChange: (busy: boolean) => void;
  uploading: boolean;
  onWorkBusyChange: (busy: boolean) => void;
  /** Inviting people comes last, once the customer has seen what they would invite them to. */
  offerTeam: boolean;
};

export function BrandMaterials({
  initialFiles,
  onInitialFilesTaken,
  onDesignSystemBusyChange,
  uploading,
  onWorkBusyChange,
  offerTeam,
}: BrandMaterialsProps) {
  const tUi = useTranslations('onboarding');
  const common = useTranslations('common');
  const { brandId, state } = useOnboarding();
  const [open, setOpen] = useState<Panel | null>(initialFiles.length ? 'files' : null);
  const queryClient = useQueryClient();
  const wasUploading = useRef(false);
  useEffect(() => {
    // Images routed straight to the Library don't change document statuses.
    if (wasUploading.current && !uploading) {
      void queryClient.invalidateQueries({ queryKey: starterReferencesQueryKey(brandId) });
    }
    wasUploading.current = uploading;
  }, [brandId, queryClient, uploading]);
  const [catalogVisited, setCatalogVisited] = useState(false);
  const [catalogBusy, setCatalogBusy] = useState(false);
  const catalogTouched = useRef(false);
  const trackCatalog = useCallback((busy: boolean) => {
    if (busy) catalogTouched.current = true;
    setCatalogBusy(busy);
  }, []);

  const live = state.documents.filter((doc) => !doc.archivedAt);
  const reading = live.filter((doc) => doc.status === 'processing').length;
  const ready = live.filter((doc) => doc.status === 'ready').length;
  const optional = tUi('m_0c6c4102d4');
  const toggle = (id: Panel) => {
    if (open === 'products') {
      if (catalogBusy) return;
      if (catalogTouched.current) {
        catalogTouched.current = false;
        void queryClient.invalidateQueries({ queryKey: starterReferencesQueryKey(brandId) });
      }
    }
    if (id === 'products') setCatalogVisited(true);
    setOpen(open === id ? null : id);
  };
  return (
    <div className="space-y-4">
      {offerTeam && (
        <div className={MATERIAL_REVEAL}>
          <div className="space-y-1">
            <h2 className="text-lg font-medium tracking-tight">{tUi('xpTeamTitle')}</h2>
            <p className="text-sm text-muted-foreground">{tUi('xpTeamHelp')}</p>
          </div>
          <InvitesScreen />
        </div>
      )}
      <div className="divide-y divide-border/60 border-y border-border/60">
        <MaterialRow
          kind="files"
          label={tUi('xpFiles')}
          detail={
            uploading || initialFiles.length
              ? common('uploading_5ce44dd')
              : reading
                ? tUi('xpFilesReading', { count: reading })
                : ready
                  ? tUi('xpFilesReady', { count: ready })
                  : optional
          }
          open={open === 'files'}
          onOpen={() => toggle('files')}
          keepMounted
        >
          <DocumentsScreen
            brandId={brandId}
            onDesignSystemBusyChange={onDesignSystemBusyChange}
            onWorkBusyChange={onWorkBusyChange}
            initialFiles={initialFiles}
            onInitialFilesTaken={onInitialFilesTaken}
          />
        </MaterialRow>
        <MaterialRow
          kind="products"
          keepMounted={catalogVisited}
          label={tUi('m_fe0a091fdb')}
          detail={optional}
          open={open === 'products'}
          onOpen={() => toggle('products')}
        >
          <CatalogScreen onBusyChange={trackCatalog} />
        </MaterialRow>
        <ConnectAccounts showHint={!offerTeam} />
      </div>
    </div>
  );
}
