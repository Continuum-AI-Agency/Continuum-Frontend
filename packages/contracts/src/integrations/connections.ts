import { z } from 'zod';

/**
 * Brand connections as both sides read them: what the Backend records when a provider refuses a
 * brand's token, and the disconnect preview Settings and the MCP connector show before a login is
 * removed.
 */

/**
 * `user_integrations.metadata.reauth`, written with `status = 'needs_reauth'` when Meta refuses a
 * brand's token (onMetaGraphError). A reconnect rewrites the metadata, which clears it.
 */
export const ConnectionReauthRecordSchema = z
  .object({
    reason: z.literal('token_rejected'),
    /** The provider's own message, e.g. "Error validating access token: …". */
    message: z.string().nullable(),
    code: z.number().int().nullable(),
    subcode: z.number().int().nullable(),
    /** Which read noticed it (publish, health_probe, meta_resync, analytics, …). */
    source: z.string(),
    at: z.string(),
  })
  .passthrough();
export type ConnectionReauthRecord = z.infer<typeof ConnectionReauthRecordSchema>;

/** A draft that loses its account when a login is removed. */
export const DisconnectAffectedDraftSchema = z.object({
  id: z.string(),
  brandId: z.string().nullable(),
  platform: z.string().nullable(),
  status: z.string(),
  scheduledDate: z.string().nullable(),
  title: z.string().nullable(),
  /** The brand account the draft re-links to right after the removal (another live login). */
  relinksTo: z.string().nullable(),
});
export type DisconnectAffectedDraft = z.infer<typeof DisconnectAffectedDraftSchema>;

/** `GET /integrations/connections/:id/disconnect-preview`. */
export const DisconnectPreviewSchema = z.object({
  integrationId: z.string(),
  provider: z.string(),
  label: z.string(),
  accountCount: z.number().int(),
  brands: z.array(z.object({ id: z.string(), name: z.string() })),
  /** Approved or scheduled drafts that come off the publish queue. */
  queuedPostCount: z.number().int(),
  /** Every unpublished draft bound to one of the login's accounts. */
  affectedDrafts: z.array(DisconnectAffectedDraftSchema),
  /** Another live login of the same person reaches every account this one does. */
  isDuplicateLogin: z.boolean(),
});
export type DisconnectPreview = z.infer<typeof DisconnectPreviewSchema>;

/** `POST /integrations/connections/:id/disconnect`. */
export const DisconnectResultSchema = z.object({
  brandsRevoked: z.array(z.string()),
  accountsRemoved: z.number().int(),
  postsDetached: z.number().int(),
  /** Detached drafts that found the same account through another login and were re-linked. */
  draftsRelinked: z.number().int(),
});
export type DisconnectResult = z.infer<typeof DisconnectResultSchema>;

/** The LinkedIn Page roles that can publish as the Page: Super admin and Content admin. */
export const LinkedInPostingRoleSchema = z.enum(['ADMINISTRATOR', 'CONTENT_ADMINISTRATOR']);

/**
 * `POST /integrations/linkedin/connections/:id/pages/refresh`: a saved LinkedIn organic login
 * asked again which Pages it can publish to. An empty `pages` says why in `outcome`.
 */
export const LinkedInPagesRefreshSchema = z.object({
  integrationId: z.string(),
  /** The LinkedIn profile behind the login, as recorded when it connected. */
  profileName: z.string().nullable(),
  /**
   * `no_posting_role`: the profile holds a role on some Page, but none that can publish.
   * `no_page_role`: LinkedIn lists no role for the profile on any Page.
   */
  outcome: z.enum(['pages_found', 'no_posting_role', 'no_page_role']),
  pages: z.array(
    z.object({
      organizationId: z.string(),
      name: z.string().nullable(),
      role: LinkedInPostingRoleSchema,
    }),
  ),
  /** Pages where the profile's only roles cannot publish (Analyst, Curator…). */
  pagesWithoutPostingRole: z.array(
    z.object({
      organizationId: z.string(),
      name: z.string().nullable(),
      roles: z.array(z.string()),
    }),
  ),
});
export type LinkedInPagesRefresh = z.infer<typeof LinkedInPagesRefreshSchema>;

/** Why the refresh could not read the Pages at all, as the `error` code of its refusal. */
export const LinkedInPagesRefreshErrorSchema = z.enum([
  'connection_not_found',
  'linkedin_organic_login_required',
  'linkedin_reconnect_required',
  'linkedin_unavailable',
]);
export type LinkedInPagesRefreshError = z.infer<typeof LinkedInPagesRefreshErrorSchema>;
