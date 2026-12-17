'use client';

// A refused watch command in words a brand admin can act on: who may manage watches, and that a
// changed watch needs a refresh rather than a retry.

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { useUiErrorMessage } from '@/i18n/errors';
import { ApiError } from '@/lib/api/errors';

export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

export function useWatchErrorText() {
  const uiText = useTranslations('automations');
  const fallback = useUiErrorMessage();
  return useCallback(
    (error: unknown) => {
      // The route answers {error: McpErrorCode, message}; ApiError.code reads payload.code only.
      if (error instanceof ApiError && error.payload?.error === 'PERMISSION_DENIED')
        return uiText('watch_error_agent');
      if (isForbidden(error)) return uiText('watch_error_forbidden');
      if (error instanceof ApiError && error.status === 409) return uiText('watch_error_conflict');
      return fallback(error);
    },
    [uiText, fallback],
  );
}
