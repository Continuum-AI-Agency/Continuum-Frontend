// Continuum Live — stage 7 "Vista cliente dentro de Live" and the weekly summary's Slack channel.
// Byte-identical in both contracts copies.
//
// A brand's client is a brand member with the `client` role (stage 6). They are invited through
// the brand team's own invite (the `brand_invite` edge function, the one Settings and
// brand_team_manage use) with that role fixed, so Live never grants anything else from here. Once
// they accept, Live serves them only the client view: client-marked, client-safe modules, no
// actions, no internal costs, no team notes, no conversations.
//
//   GET    /api/live/clients?brandId=                          → LiveClientsResponse        (operator)
//   POST   /api/live/clients  LiveClientInviteRequest           → LiveClientInviteResponse   (admin)
//   DELETE /api/live/clients/:id?brandId=&kind=member|invite    → LiveClientRevokeResponse   (admin)
//
// The weekly Live summary (digest) goes to the brand's report recipients by email and, when the
// brand picked one, to ONE Slack room of its connected workspace (a chat destination; never a
// `client` room, which needs a verdict record to be posted to).
//
//   GET    /api/live/digest/slack?brandId=                     → LiveDigestSlackResponse    (operator)
//   PUT    /api/live/digest/slack  LiveDigestSlackRequest       → LiveDigestSlackResponse    (operator)

import { z } from 'zod';

export const LIVE_CLIENTS_HTTP_PATHS = {
  clients: '/api/live/clients',
  client: '/api/live/clients/:id',
  digestSlack: '/api/live/digest/slack',
} as const;

/** `/api/live/clients/:id` for one client (member user id or invite id). */
export function liveClientPath(id: string): string {
  return LIVE_CLIENTS_HTTP_PATHS.client.replace(':id', encodeURIComponent(id));
}

const brandIdSchema = z.string().uuid();

/** A client who joined (`member`, id = their user id) or one still invited (`invite`). */
export const liveClientKindSchema = z.enum(['member', 'invite']);
export type LiveClientKind = z.infer<typeof liveClientKindSchema>;

export const liveClientSchema = z.object({
  id: z.string().uuid(),
  kind: liveClientKindSchema,
  email: z.string().nullable(),
  /** When the invite was sent (invites only). */
  invitedAt: z.string().nullable(),
  /** When an unanswered invite stops working (invites only). */
  expiresAt: z.string().nullable(),
  /** The invite email did not go out (invites only). */
  emailFailed: z.boolean(),
});
export type LiveClient = z.infer<typeof liveClientSchema>;

export const liveClientsResponseSchema = z.object({
  clients: z.array(liveClientSchema),
  /** Whether the reader may invite and revoke (owner or admin). */
  canManage: z.boolean(),
});
export type LiveClientsResponse = z.infer<typeof liveClientsResponseSchema>;

export const liveClientInviteRequestSchema = z.object({
  brandId: brandIdSchema,
  email: z.string().trim().toLowerCase().email().max(320),
});
export type LiveClientInviteRequest = z.infer<typeof liveClientInviteRequestSchema>;

export const liveClientInviteResponseSchema = z.object({
  client: liveClientSchema,
  emailSent: z.boolean(),
});
export type LiveClientInviteResponse = z.infer<typeof liveClientInviteResponseSchema>;

export const liveClientRevokeResponseSchema = z.object({
  revoked: z.object({ id: z.string().uuid(), kind: liveClientKindSchema }),
});
export type LiveClientRevokeResponse = z.infer<typeof liveClientRevokeResponseSchema>;

// ── the weekly summary's Slack room ─────────────────────────────────────────────────────────

export const liveDigestSlackRoomSchema = z.object({
  /** The chat destination id. */
  id: z.string().uuid(),
  channelName: z.string().nullable(),
});
export type LiveDigestSlackRoom = z.infer<typeof liveDigestSlackRoomSchema>;

export const liveDigestSlackResponseSchema = z.object({
  /** The room the summary goes to; null = no Slack delivery. */
  destinationId: z.string().uuid().nullable(),
  /** The brand's Slack rooms the summary may go to. */
  rooms: z.array(liveDigestSlackRoomSchema),
});
export type LiveDigestSlackResponse = z.infer<typeof liveDigestSlackResponseSchema>;

export const liveDigestSlackRequestSchema = z.object({
  brandId: brandIdSchema,
  destinationId: z.string().uuid().nullable(),
});
export type LiveDigestSlackRequest = z.infer<typeof liveDigestSlackRequestSchema>;
