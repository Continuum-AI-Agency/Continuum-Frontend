/**
 * The Facebook Login permissions an Instagram publish needs. Meta lets a person untick any of
 * them in the consent dialog and the connection still reads "connected", while every publish
 * comes back #10 "Application does not have permission".
 */
export const META_PUBLISH_SCOPES = [
  'instagram_content_publish',
  'pages_read_engagement',
  'pages_manage_posts',
] as const;

export type MetaPublishIssue = {
  /** An Instagram Login connection: it never publishes, whatever it was granted. */
  instagramLogin: boolean;
  /** Required permissions the token was not granted. Empty when the scopes were never read. */
  missingScopes: string[];
};

const stringsOf = (value: unknown): string[] | null =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : null;

/**
 * Why a Meta connection cannot publish to Instagram, read from the `user_integrations.metadata`
 * the Backend writes on connect (`meta_auth_mode`, `granted_scopes`, `publish_blocked`). Null when
 * nothing says it is blocked: a connection whose scopes were never read is given the benefit of
 * the doubt, as the Backend's own `isPublishBlocked` does.
 */
export function metaPublishIssueOf(metadata: unknown): MetaPublishIssue | null {
  const record = (metadata ?? {}) as Record<string, unknown>;
  const instagramLogin = record.meta_auth_mode === 'instagram';
  const granted = stringsOf(record.granted_scopes);
  const missingScopes =
    instagramLogin || !granted ? [] : META_PUBLISH_SCOPES.filter((s) => !granted.includes(s));
  const refused = stringsOf(record.publish_blocked)?.includes('instagram') ?? false;
  if (!instagramLogin && !refused && missingScopes.length === 0) return null;
  return { instagramLogin, missingScopes };
}

type InstagramLink = { externalAccountId: string | null; providerIntegrationId: string };

/**
 * The brand's Instagram publish problem, if any. An Instagram account is blocked only when every
 * connection linking it to the brand is blocked: the publisher falls back to another link of the
 * same account, so one working link means it publishes.
 */
export function brandMetaPublishIssue(
  links: InstagramLink[],
  metadataByIntegrationId: ReadonlyMap<string, unknown>,
): MetaPublishIssue | null {
  const byAccount = new Map<string, Array<MetaPublishIssue | null>>();
  for (const link of links) {
    const key = link.externalAccountId ?? link.providerIntegrationId;
    const issues = byAccount.get(key) ?? [];
    issues.push(metaPublishIssueOf(metadataByIntegrationId.get(link.providerIntegrationId)));
    byAccount.set(key, issues);
  }
  const blocked = [...byAccount.values()]
    .filter((issues) => issues.every((issue) => issue !== null))
    .flat() as MetaPublishIssue[];
  if (blocked.length === 0) return null;
  return {
    instagramLogin: blocked.some((issue) => issue.instagramLogin),
    missingScopes: META_PUBLISH_SCOPES.filter((s) =>
      blocked.some((issue) => issue.missingScopes.includes(s)),
    ),
  };
}
