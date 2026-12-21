'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { DocumentView } from '@/components/documents/types';
import { useDocuments } from '@/components/documents/useDocuments';
import { GoogleDriveImportButton } from '@/components/integrations/google-drive';
import { DocumentSourceIcon } from '@/components/onboarding/PlatformIcons';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

// Stable: useDocuments re-seeds whenever its seed changes identity.
const NO_SEED: DocumentView[] = [];

export function GoogleDriveHandoff({ brandId, brandName }: { brandId: string; brandName: string }) {
  const uiText = useTranslations('common');
  const [finished, setFinished] = useState(false);
  // The brand's documents over realtime, so the dialog can show each import being parsed.
  const { documents } = useDocuments(brandId, NO_SEED);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <DocumentSourceIcon source="google-drive" size={20} />
            {uiText('driveHandoffTitle')}
          </CardTitle>
          <CardDescription>{uiText('driveHandoffBody', { brand: brandName })}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <GoogleDriveImportButton
            brandId={brandId}
            size="lg"
            variant="cta"
            className="w-full"
            documents={documents}
            onFinished={(items) => {
              if (items.some((item) => item.status !== 'failed')) setFinished(true);
            }}
          />
          {finished ? (
            <p role="status" className="text-sm text-muted-foreground">
              {uiText('driveHandoffDone')}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
