'use client';

// The Granola call picker over the Backend /api/live/granola routes: the team's (Continuum staff
// only; the Backend checks it on every call) and each person's own (/me: their connection, their
// calls, their owner/admin brands). Every answer is parsed against its contracts schema.

import {
  type GranolaAssignResponse,
  type GranolaBrandsResponse,
  type GranolaCallResponse,
  type GranolaCallsQuery,
  type GranolaCallsResponse,
  type GranolaConnectInput,
  type GranolaConnectionResponse,
  type GranolaConnectionsResponse,
  type GranolaDisconnectResponse,
  type GranolaMyConnectionResponse,
  type GranolaSyncResponse,
  type GranolaUserConnectInput,
  granolaAssignResponseSchema,
  granolaBrandsResponseSchema,
  granolaCallResponseSchema,
  granolaCallsResponseSchema,
  granolaConnectionResponseSchema,
  granolaConnectionsResponseSchema,
  granolaDisconnectResponseSchema,
  granolaMyConnectionResponseSchema,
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

/** A person's own Granola connection (Settings → connections, and the picker's "Mine"). */
export type MyGranolaApi = {
  mine(): Promise<GranolaMyConnectionResponse>;
  connect(body: GranolaUserConnectInput): Promise<GranolaConnectionResponse>;
  disconnect(): Promise<GranolaDisconnectResponse>;
};

export const myGranolaApi: MyGranolaApi = {
  mine: () =>
    request<GranolaMyConnectionResponse>({
      path: granolaPath('mine'),
      schema: granolaMyConnectionResponseSchema,
    }),
  connect: (body) =>
    request<GranolaConnectionResponse>({
      path: granolaPath('mine'),
      method: 'POST',
      body,
      schema: granolaConnectionResponseSchema,
      // One call to Granola checks the key.
      timeoutMs: 30_000,
    }),
  disconnect: () =>
    request<GranolaDisconnectResponse>({
      path: granolaPath('mine'),
      method: 'DELETE',
      schema: granolaDisconnectResponseSchema,
    }),
};

const notForMine = () =>
  Promise.reject(new Error('Not available for your own Granola connection.'));

/**
 * The picker over a person's own calls. Same shape as the team's, so the picker is one component:
 * there are no other connections to list (the card shows theirs), no held-for-a-new-brand, and
 * no onboarding matches — a person only sends their calls to brands they already administer.
 */
export const myGranolaPickerApi: GranolaApi = {
  connections: async () => {
    const { deployed, connection } = await myGranolaApi.mine();
    return { deployed, connections: connection ? [connection] : [] };
  },
  connect: notForMine,
  sync: () =>
    request<GranolaSyncResponse>({
      path: granolaPath('mySync'),
      method: 'POST',
      body: {},
      schema: granolaSyncResponseSchema,
      timeoutMs: 120_000,
    }),
  calls: (query) =>
    request<GranolaCallsResponse>({
      path: `${granolaPath('myCalls')}${queryOf({ ...query })}`,
      schema: granolaCallsResponseSchema,
    }),
  assign: (callId, brandId, locale) =>
    request<GranolaAssignResponse>({
      path: granolaPath('myAssign', callId),
      method: 'POST',
      body: { brandId, locale },
      schema: granolaAssignResponseSchema,
      timeoutMs: 120_000,
    }),
  hold: notForMine,
  ignore: (callId) =>
    request<GranolaCallResponse>({
      path: granolaPath('myIgnore', callId),
      method: 'POST',
      body: {},
      schema: granolaCallResponseSchema,
    }),
  brands: (q) =>
    request<GranolaBrandsResponse>({
      path: `${granolaPath('myBrands')}${queryOf({ q })}`,
      schema: granolaBrandsResponseSchema,
    }),
  matches: async () => ({ calls: [] }),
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
