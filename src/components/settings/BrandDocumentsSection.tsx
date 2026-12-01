'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DocumentManager } from '@/components/documents';
import type { OnboardingDocument } from '@/lib/onboarding/state';
import { trackSettingsChange } from '@/lib/settings/telemetry';

interface BrandDocumentsSectionProps {
  brandId: string;
  documents: OnboardingDocument[];
  canEdit: boolean;
}

export function BrandDocumentsSection({ brandId, documents, canEdit }: BrandDocumentsSectionProps) {
  const router = useRouter();
  const uiText = useTranslations('common');
  return (
    <DocumentManager
      brandId={brandId}
      seed={documents}
      density="full"
      onStateChange={() => router.refresh()}
      onUploadedAction={(count) => trackSettingsChange('document_uploaded', { count })}
      emptyHint={uiText('brandDocumentsHint')}
      readOnly={!canEdit}
    />
  );
}
