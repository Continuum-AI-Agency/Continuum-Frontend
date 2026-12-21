/**
 * The Facebook Login permissions an Instagram publish needs, as Meta lists them for the Instagram
 * API with Facebook Login: https://developers.facebook.com/docs/instagram-platform/content-publishing
 * Meta lets a person untick any of them in the consent dialog and the connection still reads
 * "connected", while every publish comes back #10 "Application does not have permission".
 */
export const META_PUBLISH_SCOPES = [
  'instagram_basic',
  'instagram_content_publish',
  'pages_read_engagement',
] as const;

/** A connection that cannot publish to Instagram. */
export type MetaPublishBlock = {
  /** An Instagram Login connection: it never publishes, whatever it was granted. */
  instagramLogin: boolean;
  /** Required permissions the token was not granted. */
  missingScopes: string[];
};

/**
 * Null: it can publish. A block: it cannot. `unverified`: nothing says either way (scopes never
 * read, the metadata row missing, or the lookup failed), so a reconnect is asked for, softly.
 */
export type MetaPublishIssue = MetaPublishBlock | { unverified: true };

const UNVERIFIED: MetaPublishIssue = { unverified: true };

const isBlock = (issue: MetaPublishIssue | null): issue is MetaPublishBlock =>
  issue !== null && !('unverified' in issue);

const stringsOf = (value: unknown): string[] | null =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : null;

/**
 * Whether a Meta connection can publish to Instagram, read from the `user_integrations.metadata`
 * the Backend writes on connect (`meta_auth_mode`, `granted_scopes`, `publish_blocked`). A
 * connection whose scopes were never read is unverified, never cleared.
 */
export function metaPublishIssueOf(metadata: unknown): MetaPublishIssue | null {
  const record = (metadata ?? {}) as Record<string, unknown>;
  const instagramLogin = record.meta_auth_mode === 'instagram';
  const granted = stringsOf(record.granted_scopes);
  const missingScopes =
    instagramLogin || !granted ? [] : META_PUBLISH_SCOPES.filter((s) => !granted.includes(s));
  const refused = stringsOf(record.publish_blocked)?.includes('instagram') ?? false;
  if (instagramLogin || refused || missingScopes.length > 0)
    return { instagramLogin, missingScopes };
  return granted ? null : UNVERIFIED;
}

export type MetaAccountLink = { externalAccountId: string | null; providerIntegrationId: string };

/**
 * The brand's Instagram publish problem, if any. The publisher falls back to another link of the
 * same account, so an account is cleared by one verified link, blocked only when every link is
 * blocked, and unverified otherwise. Any blocked account outranks an unverified one.
 */
export function brandMetaPublishIssue(
  links: MetaAccountLink[],
  metadataByIntegrationId: ReadonlyMap<string, unknown>,
): MetaPublishIssue | null {
  const byAccount = new Map<string, Array<MetaPublishIssue | null>>();
  for (const link of links) {
    const key = link.externalAccountId ?? link.providerIntegrationId;
    const issues = byAccount.get(key) ?? [];
    issues.push(metaPublishIssueOf(metadataByIntegrationId.get(link.providerIntegrationId)));
    byAccount.set(key, issues);
  }
  const uncleared = [...byAccount.values()].filter((issues) => !issues.includes(null));
  const blocked = uncleared
    .filter((issues) => issues.every(isBlock))
    .flat()
    .filter(isBlock);
  if (blocked.length === 0) return uncleared.length > 0 ? UNVERIFIED : null;
  return {
    instagramLogin: blocked.some((issue) => issue.instagramLogin),
    missingScopes: META_PUBLISH_SCOPES.filter((s) =>
      blocked.some((issue) => issue.missingScopes.includes(s)),
    ),
  };
}
