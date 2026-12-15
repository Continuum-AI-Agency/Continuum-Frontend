// Continuum Live × Granola — the staff call picker over /api/live/granola (Backend
// App/live/granola). Calls recorded in Granola are synced as metadata only; Continuum staff
// assign one to a brand (its transcript is fetched only then), hold it for a brand that does not
// exist yet, or ignore it. What a call says about the brand's context reaches the brand's owner as
// Inbox proposals; nothing is learned until the owner approves.

import { z } from 'zod';

const uuid = z.string().uuid();

export const GRANOLA_PATHS = {
  /** GET the connections · POST connect a Granola API key (Continuum staff). */
  connections: '/api/live/granola/connections',
  /** POST sync one connection now (otherwise every 15 minutes). */
  sync: '/api/live/granola/connections/:id/sync',
  /** GET the call picker (filters in the query). */
  calls: '/api/live/granola/calls',
  /** POST assign a call to a brand. */
  assign: '/api/live/granola/calls/:id/assign',
  /** POST hold a call for a brand that does not exist yet. */
  hold: '/api/live/granola/calls/:id/hold',
  /** POST ignore a call (an internal meeting). */
  ignore: '/api/live/granola/calls/:id/ignore',
  /** GET brands to assign to (search) with their domains. */
  brands: '/api/live/granola/brands',
  /** GET held calls that look like one brand (a brand just created). */
  matches: '/api/live/granola/brands/:id/matches',
  /** POST (a brand's operator) build the canvas of a call imported without one. */
  callSession: '/api/live/calls/:id/session',
  /** GET my own Granola connection · POST connect (or replace) my key · DELETE disconnect. */
  mine: '/api/live/granola/me',
  /** POST sync my own connection now (otherwise every 15 minutes). */
  mySync: '/api/live/granola/me/sync',
  /** GET the calls of my own connection (filters in the query). */
  myCalls: '/api/live/granola/me/calls',
  /** POST assign one of my calls to a brand where I am owner or admin. */
  myAssign: '/api/live/granola/me/calls/:id/assign',
  /** POST ignore one of my calls. */
  myIgnore: '/api/live/granola/me/calls/:id/ignore',
  /** GET the brands my calls may go to (owner or admin), with their domains. */
  myBrands: '/api/live/granola/me/brands',
} as const;
export type GranolaPathName = keyof typeof GRANOLA_PATHS;

export function granolaPath(name: GranolaPathName, id?: string): string {
  const path: string = GRANOLA_PATHS[name];
  return id === undefined ? path : path.replace(':id', encodeURIComponent(id));
}

/** The version of the consent text staff accept when connecting (stored on the connection). */
export const GRANOLA_CONSENT_VERSION = '2026-12-15';

/**
 * The version of the consent text a person accepts when connecting their OWN Granola (stored on
 * their connection). Bump it when the text changes; an older version is refused at connect.
 */
export const GRANOLA_USER_CONSENT_VERSION = '2026-12-15';

/**
 * Why a connection stopped syncing (`lastError`): Granola refused the key (revoked, mistyped), or
 * the key's plan has no API access (Granola's API needs Business or Enterprise).
 */
export const granolaConnectionErrorSchema = z.enum(['key_invalid', 'no_api_access']);
export type GranolaConnectionError = z.infer<typeof granolaConnectionErrorSchema>;

/** The error codes POST /me answers with (400), besides invalid_request. */
export const GRANOLA_CONNECT_ERRORS = {
  /** Not shaped like a Granola API key (grn_…). Nothing was sent to Granola. */
  keyFormat: 'granola_key_format',
  /** Granola did not accept the key. */
  keyInvalid: 'granola_key_invalid',
  /** The key is valid but its Granola plan has no API access. */
  noApiAccess: 'granola_no_api_access',
  /** The consent text changed since the page loaded. */
  consentOutdated: 'granola_consent_outdated',
} as const;

export const granolaCallStatusSchema = z.enum(['held', 'assigned', 'ignored']);
export type GranolaCallStatus = z.infer<typeof granolaCallStatusSchema>;

export const granolaSuggestionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('suggested'), brandId: uuid, brandName: z.string().nullable() }),
  z.object({
    kind: z.literal('ambiguous'),
    brands: z.array(z.object({ brandId: uuid, brandName: z.string().nullable() })),
  }),
  z.object({ kind: z.literal('none') }),
]);
export type GranolaSuggestion = z.infer<typeof granolaSuggestionSchema>;

export const granolaConnectionSchema = z.object({
  id: uuid,
  /** 'internal': Continuum's team key · 'brand': a brand's key (not built) · 'user': one person's own. */
  kind: z.enum(['internal', 'brand', 'user']),
  brandId: uuid.nullable(),
  label: z.string(),
  keyLast4: z.string(),
  ownDomains: z.array(z.string()),
  syncedThrough: z.string().nullable(),
  createdAt: z.string(),
  /** The person a 'user' connection belongs to. Optional: older Backends do not send it. */
  ownerUserId: uuid.nullable().optional(),
  /** 'broken': Granola refused the key on the last sync (lastError says why); absent = ok. */
  status: z.enum(['ok', 'broken']).optional(),
  lastError: granolaConnectionErrorSchema.nullable().optional(),
  /** Sync only this Granola folder (its id), or every note the key sees. */
  folderId: z.string().nullable().optional(),
});
export type GranolaConnection = z.infer<typeof granolaConnectionSchema>;

export const granolaCallSchema = z.object({
  id: uuid,
  connectionId: uuid,
  title: z.string(),
  meetingAt: z.string(),
  attendees: z.array(z.object({ name: z.string().nullable(), email: z.string() })),
  domains: z.array(z.string()),
  webUrl: z.string().nullable(),
  status: granolaCallStatusSchema,
  brandId: uuid.nullable(),
  brandName: z.string().nullable(),
  prospect: z.string().nullable(),
  callId: uuid.nullable(),
  decidedAt: z.string().nullable(),
  suggestion: granolaSuggestionSchema,
});
export type GranolaCall = z.infer<typeof granolaCallSchema>;

export const granolaBrandSchema = z.object({
  id: uuid,
  name: z.string(),
  domains: z.array(z.string()),
});
export type GranolaBrand = z.infer<typeof granolaBrandSchema>;

export const granolaConnectInputSchema = z.object({
  label: z.string().trim().min(1).max(120),
  apiKey: z.string().trim().min(8).max(500),
  ownDomains: z.array(z.string().trim().min(3).max(200)).max(20).default([]),
  consentVersion: z.literal(GRANOLA_CONSENT_VERSION),
});
export type GranolaConnectInput = z.infer<typeof granolaConnectInputSchema>;

/** A person connects their own Granola: a personal API key, an optional folder, their consent. */
export const granolaUserConnectInputSchema = z.object({
  apiKey: z.string().trim().min(8).max(500),
  folderId: z.string().trim().min(1).max(100).nullable().default(null),
  consentVersion: z.string().min(1).max(40),
});
export type GranolaUserConnectInput = z.input<typeof granolaUserConnectInputSchema>;

export const granolaCallsQuerySchema = z.object({
  status: granolaCallStatusSchema.optional(),
  q: z.string().trim().max(200).optional(),
  domain: z.string().trim().max(200).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});
export type GranolaCallsQuery = z.infer<typeof granolaCallsQuerySchema>;

export const granolaAssignInputSchema = z.object({
  brandId: uuid,
  locale: z.enum(['es', 'en']).default('es'),
});
export type GranolaAssignInput = z.infer<typeof granolaAssignInputSchema>;

export const granolaHoldInputSchema = z.object({
  prospect: z.string().trim().max(200).nullable().default(null),
});
export type GranolaHoldInput = z.infer<typeof granolaHoldInputSchema>;

export const granolaConnectionsResponseSchema = z.object({
  /** False while the Granola tables are not deployed: the picker says so and does nothing. */
  deployed: z.boolean(),
  connections: z.array(granolaConnectionSchema),
});
export type GranolaConnectionsResponse = z.infer<typeof granolaConnectionsResponseSchema>;

export const granolaConnectionResponseSchema = z.object({ connection: granolaConnectionSchema });

/** GET /me: my own connection, or null; `deployed: false` while per-user Granola is not deployed. */
export const granolaMyConnectionResponseSchema = z.object({
  deployed: z.boolean(),
  connection: granolaConnectionSchema.nullable(),
});
export type GranolaMyConnectionResponse = z.infer<typeof granolaMyConnectionResponseSchema>;

export const granolaDisconnectResponseSchema = z.object({ disconnected: z.boolean() });
export type GranolaDisconnectResponse = z.infer<typeof granolaDisconnectResponseSchema>;
export type GranolaConnectionResponse = z.infer<typeof granolaConnectionResponseSchema>;

export const granolaSyncResponseSchema = z.object({
  synced: z.number().int().nonnegative(),
  through: z.string().nullable(),
});
export type GranolaSyncResponse = z.infer<typeof granolaSyncResponseSchema>;

export const granolaCallsResponseSchema = z.object({ calls: z.array(granolaCallSchema) });
export type GranolaCallsResponse = z.infer<typeof granolaCallsResponseSchema>;

export const granolaCallResponseSchema = z.object({ call: granolaCallSchema });
export type GranolaCallResponse = z.infer<typeof granolaCallResponseSchema>;

export const granolaAssignResponseSchema = z.object({
  call: granolaCallSchema,
  /** The brand's call (live_calls) the transcript became. */
  callId: uuid,
  /** The call's canvas, when the assigning staff member is a brand member (else built later). */
  canvasId: z.string().nullable(),
  /** Context proposals filed in the brand's Inbox for its owner to approve. */
  proposals: z.number().int().nonnegative(),
});
export type GranolaAssignResponse = z.infer<typeof granolaAssignResponseSchema>;

export const granolaBrandsResponseSchema = z.object({ brands: z.array(granolaBrandSchema) });
export type GranolaBrandsResponse = z.infer<typeof granolaBrandsResponseSchema>;

export const liveCallSessionResponseSchema = z.object({ canvasId: z.string() });
export type LiveCallSessionResponse = z.infer<typeof liveCallSessionResponseSchema>;
