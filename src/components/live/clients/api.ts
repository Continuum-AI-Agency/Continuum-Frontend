'use client';

// The brand's clients on Live (stage 7) and the weekly summary's Slack room, over the Backend.
// Every call goes through `src/lib/api/http.ts` (bearer attached there) and parses the answer
// against its contracts schema. The invite itself is the brand team's own (brand_invite), with
// the role fixed to `client` on the Backend.

import {
  LIVE_CLIENTS_HTTP_PATHS,
  type LiveClientInviteResponse,
  type LiveClientKind,
  type LiveClientRevokeResponse,
  type LiveClientsResponse,
  type LiveDigestSlackResponse,
  liveClientInviteResponseSchema,
  liveClientPath,
  liveClientRevokeResponseSchema,
  liveClientsResponseSchema,
  liveDigestSlackResponseSchema,
} from '@continuum/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/http';

export const clientsQueryKeys = {
  clients: (brandId: string) => ['live', brandId, 'clients'] as const,
  digestSlack: (brandId: string) => ['live', brandId, 'digest-slack'] as const,
};

const query = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;

export const clientsApi = {
  list: (brandId: string) =>
    request<LiveClientsResponse>({
      path: `${LIVE_CLIENTS_HTTP_PATHS.clients}${query({ brandId })}`,
      schema: liveClientsResponseSchema,
    }),
  invite: (brandId: string, email: string) =>
    request<LiveClientInviteResponse>({
      path: LIVE_CLIENTS_HTTP_PATHS.clients,
      method: 'POST',
      body: { brandId, email },
      schema: liveClientInviteResponseSchema,
    }),
  revoke: (brandId: string, id: string, kind: LiveClientKind) =>
    request<LiveClientRevokeResponse>({
      path: `${liveClientPath(id)}${query({ brandId, kind })}`,
      method: 'DELETE',
      schema: liveClientRevokeResponseSchema,
    }),
  digestSlack: (brandId: string) =>
    request<LiveDigestSlackResponse>({
      path: `${LIVE_CLIENTS_HTTP_PATHS.digestSlack}${query({ brandId })}`,
      schema: liveDigestSlackResponseSchema,
    }),
  setDigestSlack: (brandId: string, destinationId: string | null) =>
    request<LiveDigestSlackResponse>({
      path: LIVE_CLIENTS_HTTP_PATHS.digestSlack,
      method: 'PUT',
      body: { brandId, destinationId },
      schema: liveDigestSlackResponseSchema,
    }),
};

export function useLiveClients(brandId: string, enabled = true) {
  return useQuery({
    queryKey: clientsQueryKeys.clients(brandId),
    queryFn: () => clientsApi.list(brandId),
    enabled,
    staleTime: 15_000,
    retry: false,
  });
}

export function useInviteClient(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (email: string) => clientsApi.invite(brandId, email),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: clientsQueryKeys.clients(brandId) }),
  });
}

export function useRevokeClient(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; kind: LiveClientKind }) =>
      clientsApi.revoke(brandId, input.id, input.kind),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: clientsQueryKeys.clients(brandId) }),
  });
}

export function useDigestSlack(brandId: string, enabled = true) {
  return useQuery({
    queryKey: clientsQueryKeys.digestSlack(brandId),
    queryFn: () => clientsApi.digestSlack(brandId),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

export function useSetDigestSlack(brandId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (destinationId: string | null) => clientsApi.setDigestSlack(brandId, destinationId),
    onSuccess: (response) =>
      queryClient.setQueryData(clientsQueryKeys.digestSlack(brandId), response),
  });
}
