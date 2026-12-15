'use client';

// The Granola call picker over the Backend /api/live/granola routes (Continuum staff only; the
// Backend checks it on every call). Every answer is parsed against its contracts schema.

import {
  type GranolaAssignResponse,
  type GranolaBrandsResponse,
  type GranolaCallResponse,
  type GranolaCallsQuery,
  type GranolaCallsResponse,
  type GranolaConnectInput,
  type GranolaConnectionResponse,
  type GranolaConnectionsResponse,
  type GranolaSyncResponse,
  granolaAssignResponseSchema,
  granolaBrandsResponseSchema,
  granolaCallResponseSchema,
  granolaCallsResponseSchema,
  granolaConnectionResponseSchema,
  granolaConnectionsResponseSchema,
  granolaPath,
  granolaSyncResponseSchema,
  type LiveCallSessionResponse,
  liveCallSessionResponseSchema,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';

function queryOf(query: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
}

export type GranolaApi = {
  connections(): Promise<GranolaConnectionsResponse>;
  connect(body: GranolaConnectInput): Promise<GranolaConnectionResponse>;
  sync(connectionId: string): Promise<GranolaSyncResponse>;
  calls(query: GranolaCallsQuery): Promise<GranolaCallsResponse>;
  assign(callId: string, brandId: string, locale: 'es' | 'en'): Promise<GranolaAssignResponse>;
  hold(callId: string, prospect: string | null): Promise<GranolaCallResponse>;
  ignore(callId: string): Promise<GranolaCallResponse>;
  brands(q: string): Promise<GranolaBrandsResponse>;
  matches(brandId: string): Promise<GranolaCallsResponse>;
};

export const granolaApi: GranolaApi = {
  connections: () =>
    request<GranolaConnectionsResponse>({
      path: granolaPath('connections'),
      schema: granolaConnectionsResponseSchema,
    }),
  connect: (body) =>
    request<GranolaConnectionResponse>({
      path: granolaPath('connections'),
      method: 'POST',
      body,
      schema: granolaConnectionResponseSchema,
    }),
  sync: (connectionId) =>
    request<GranolaSyncResponse>({
      path: granolaPath('sync', connectionId),
      method: 'POST',
      body: {},
      schema: granolaSyncResponseSchema,
      timeoutMs: 120_000,
    }),
  calls: (query) =>
    request<GranolaCallsResponse>({
      path: `${granolaPath('calls')}${queryOf({ ...query })}`,
      schema: granolaCallsResponseSchema,
    }),
  assign: (callId, brandId, locale) =>
    request<GranolaAssignResponse>({
      path: granolaPath('assign', callId),
      method: 'POST',
      body: { brandId, locale },
      schema: granolaAssignResponseSchema,
      // The transcript is fetched and read once by the content model.
      timeoutMs: 120_000,
    }),
  hold: (callId, prospect) =>
    request<GranolaCallResponse>({
      path: granolaPath('hold', callId),
      method: 'POST',
      body: { prospect },
      schema: granolaCallResponseSchema,
    }),
  ignore: (callId) =>
    request<GranolaCallResponse>({
      path: granolaPath('ignore', callId),
      method: 'POST',
      body: {},
      schema: granolaCallResponseSchema,
    }),
  brands: (q) =>
    request<GranolaBrandsResponse>({
      path: `${granolaPath('brands')}${queryOf({ q })}`,
      schema: granolaBrandsResponseSchema,
    }),
  matches: (brandId) =>
    request<GranolaCallsResponse>({
      path: granolaPath('matches', brandId),
      schema: granolaCallsResponseSchema,
    }),
};

/** A brand operator builds the canvas of a call imported without one (a staff import). */
export function buildCallSession(
  brandId: string,
  callId: string,
  locale: 'es' | 'en',
): Promise<LiveCallSessionResponse> {
  return request<LiveCallSessionResponse>({
    path: granolaPath('callSession', callId),
    method: 'POST',
    body: { brandId, locale },
    schema: liveCallSessionResponseSchema,
    timeoutMs: 60_000,
  });
}
