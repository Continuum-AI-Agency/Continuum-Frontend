'use client';

// Turns a Photoshop, Illustrator or Premiere file already in the Library into an editable Forge
// template (POST /api/ai-studio/templates/:id/import-design), then opens it. Only on a click: the
// import is a forge run.

import type { MediaAsset } from '@continuum/contracts';
import { LayoutTemplate, Loader2 } from 'lucide-react';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useState } from 'react';
import { isForgeDesignFile } from '@/components/forge/designFiles';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast-imperative';
import { useUiErrorMessage } from '@/i18n/errors';
import { useRouter } from '@/i18n/navigation';
import { importDesignTemplate } from '@/lib/library/templateSources';
import { canEditLibrary, useBrandRole } from '@/lib/library/useBrandRole';

export function MakeTemplateButton({ brandId, asset }: { brandId: string; asset: MediaAsset }) {
  const translateUi = useUiTranslations('library');
  const uiErrorMessage = useUiErrorMessage();
  const role = useBrandRole(brandId);
  const router = useRouter();
  const [making, setMaking] = useState(false);

  if (!isForgeDesignFile(asset.fileName) || !canEditLibrary(role)) return null;

  const make = async () => {
    setMaking(true);
    try {
      const { assetId } = await importDesignTemplate(brandId, asset.id);
      router.push(`/forge?template=${encodeURIComponent(assetId)}`);
    } catch (error) {
      toast.error(translateUi('makeTemplateFailed'), {
        description: (error instanceof Error && uiErrorMessage(error)) || undefined,
      });
    } finally {
      setMaking(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-testid="make-template"
      disabled={making}
      onClick={() => void make()}
      title={translateUi('makeTemplateHint')}
    >
      {making ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <LayoutTemplate className="size-3.5" aria-hidden />
      )}{' '}
      {translateUi(making ? 'makingTemplate' : 'makeTemplate')}
    </Button>
  );
}
