// The brand's accounts linked twice (two people connected the same Instagram, Facebook page…), as
// the Backend reads them: GET /api/live/connections/twins?brandId= (App/live/routes.ts, the same
// twin rule Live's reads follow: the link with the read permission, renewed last, is read). The
// connections board marks the other link «No se usa» (owner approved mockup 04, 2026-12-29).
//
// The schema mirrors the Backend route's response; it moves into @continuum/contracts with the
// next contracts sync.

import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/lib/api/http';
import type { ConnectionTwinInput } from './connectionBoard';

export const LIVE_CONNECTION_TWINS_PATH = '/api/live/connections/twins';

const connectionTwinSchema = z.object({
  integrationAccountId: z.string(),
  platform: z.string(),
  externalAccountId: z.string(),
  readFrom: z.boolean(),
  supersededBy: z.string().nullable(),
  readGrant: z.enum(['granted', 'lacking', 'unknown']),
  needsReconnect: z.boolean(),
  renewedAt: z.string().nullable(),
});

export const connectionTwinsResponseSchema = z.object({ twins: z.array(connectionTwinSchema) });

export type ConnectionTwin = z.infer<typeof connectionTwinSchema>;

export async function fetchConnectionTwins(brandId: string): Promise<ConnectionTwinInput[]> {
  const { twins } = await request<z.infer<typeof connectionTwinsResponseSchema>>({
    path: `${LIVE_CONNECTION_TWINS_PATH}?brandId=${encodeURIComponent(brandId)}`,
    schema: connectionTwinsResponseSchema,
  });
  return twins;
}

export const connectionTwinsQueryKey = (brandId: string) => ['connection-twins', brandId] as const;

/**
 * The brand's twin links; empty while unread or when the read fails (the board then lists every
 * account alone, as before).
 */
export function useConnectionTwins(brandId: string | null | undefined) {
  return useQuery({
    queryKey: connectionTwinsQueryKey(brandId ?? ''),
    queryFn: () => fetchConnectionTwins(brandId ?? ''),
    enabled: Boolean(brandId),
    retry: false,
    staleTime: 60_000,
  });
}
