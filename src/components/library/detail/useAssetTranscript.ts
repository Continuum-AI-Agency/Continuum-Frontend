'use client';

// The open asset's spoken track, read when the modal opens (video assets only) rather than
// shipped with every grid card: a long transcript is the heaviest column on the row. The '' vs
// null distinction survives the wire and is resolved into a view state by transcriptView().

import { LIBRARY_API, libraryApiPath, libraryTranscriptResponseSchema } from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import { useUiErrorMessage } from '@/i18n/errors';
import { http } from '@/lib/api/http';
import { type TranscriptView, transcriptView } from './transcriptSegments';

export type UseAssetTranscriptResult = {
  loading: boolean;
  error: string | null;
  view: TranscriptView;
  source: string | null;
  language: string | null;
};

const UNTRANSCRIBED: TranscriptView = { status: 'untranscribed' };

export function useAssetTranscript(
  brandId: string,
  assetId: string,
  enabled: boolean,
): UseAssetTranscriptResult {
  const uiErrorText = useUiErrorMessage();
  const { data, error, isPending } = useQuery({
    queryKey: ['library', 'transcript', brandId, assetId],
    queryFn: ({ signal }) =>
      http.request<z.infer<typeof libraryTranscriptResponseSchema>>({
        path: libraryApiPath(LIBRARY_API.transcript, { brandId, assetId }),
        schema: libraryTranscriptResponseSchema,
        signal,
      }),
    enabled,
  });

  return {
    loading: enabled && isPending,
    error: error ? uiErrorText(error) : null,
    view: data
      ? transcriptView({ transcript: data.transcript, transcriptSegments: data.transcriptSegments })
      : UNTRANSCRIBED,
    source: data?.transcriptSource ?? null,
    language: data?.transcriptLanguage ?? null,
  };
}
