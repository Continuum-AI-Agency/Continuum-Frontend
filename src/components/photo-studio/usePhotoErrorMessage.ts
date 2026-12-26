'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { useUiErrorMessage } from '@/i18n/errors';
import { PhotoProjectError } from '@/lib/api/photoProjects.client';
import { MissingPixelsError, UnsupportedFormatError } from './photoExport';

/** Why a photo operation failed, in the reader's language and naming the layers at fault. */
export function usePhotoErrorMessage() {
  const t = useTranslations('photo');
  const uiErrorText = useUiErrorMessage();
  return useCallback(
    (error: unknown): string => {
      if (error instanceof MissingPixelsError) {
        return t('missingPixels', { layers: error.layerNames.join(', ') });
      }
      if (error instanceof UnsupportedFormatError) return t('unsupportedFormat');
      if (!(error instanceof PhotoProjectError)) return uiErrorText(error);
      switch (error.code) {
        case 'missing_source':
          return t('missingSource', { layers: error.layerNames.join(', ') });
        case 'conflict':
          return t('conflictDescription');
        case 'not_found':
          return t('notFound');
        case 'unauthorized':
          return t('signInAgain');
        default:
          return t('requestFailed');
      }
    },
    [t, uiErrorText],
  );
}
