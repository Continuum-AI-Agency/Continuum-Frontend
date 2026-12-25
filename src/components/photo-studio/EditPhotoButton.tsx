'use client';

import type { MediaAsset } from '@continuum/contracts';
import { Layers2, Spinner } from '@/components/icons';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/ToastProvider';
import { useRouter } from '@/i18n/navigation';
import { isEditablePhoto, openPhotoProject, studioPhotoHref } from '@/lib/api/photoProjects.client';
import { usePhotoErrorMessage } from './usePhotoErrorMessage';

/** Library → photo editor: reopens the asset's photo project, or starts one from its current version. */
export function EditPhotoButton({ brandId, asset }: { brandId: string; asset: MediaAsset }) {
  const t = useTranslations('photo');
  const errorText = usePhotoErrorMessage();
  const router = useRouter();
  const { show } = useToast();
  const [opening, setOpening] = useState(false);

  if (!isEditablePhoto(asset)) return null;

  const open = async () => {
    setOpening(true);
    try {
      router.push(studioPhotoHref(await openPhotoProject({ brandId, asset })));
    } catch (error) {
      show({ title: t('openFailed'), description: errorText(error), variant: 'error' });
    } finally {
      setOpening(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={opening}
      onClick={() => void open()}
    >
      {opening ? (
        <Spinner className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <Layers2 className="size-3.5" aria-hidden />
      )}
      {t('editPhoto')}
    </Button>
  );
}
