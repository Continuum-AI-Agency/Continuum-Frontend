// What, if anything, is wrong with the Meta logins behind a brand's linked Facebook Pages and
// Instagram accounts. Two problems, one remedy (reconnect with Facebook):
//  - reauth: Meta rejected the login's token. The Backend flips `user_integrations.status` to
//    `needs_reauth` on any read Meta refuses and records `metadata.reauth` with Meta's message.
//  - publish: the login is alive but cannot publish to Instagram (see metaPublishScopes).
// A brand account linked through a live login as well as a dead one still works (the publisher
// falls back), so an account counts as broken only when every link to it is dead.

import { needsReconnectStatus } from './loginStatus';
import {
  brandMetaPublishIssue,
  type MetaAccountLink,
  type MetaPublishIssue,
} from './metaPublishScopes';

export type MetaConnectionRow = {
  id: string;
  userId: string | null;
  status: string | null;
  metadata: unknown;
};

export type MetaReauthNotice = {
  /** What Meta said when it refused the token, when the Backend recorded it. */
  message: string | null;
  /** When Meta refused it (ISO), when recorded. */
  at: string | null;
  /** At least one rejected login is the viewer's own, so their reconnect repairs it. */
  ownedByViewer: boolean;
};

export type BrandMetaConnectionIssue = {
  reauth: MetaReauthNotice | null;
  publish: MetaPublishIssue | null;
};

export type BrandMetaLinks = {
  facebook: MetaAccountLink[];
  instagram: MetaAccountLink[];
};

const MAX_MESSAGE_LENGTH = 280;

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Meta's own words and the time from `metadata.reauth`, if the Backend recorded them. */
export function metaReauthDetailOf(metadata: unknown): {
  message: string | null;
  at: string | null;
} {
  const reauth =
    metadata && typeof metadata === 'object'
      ? (metadata as Record<string, unknown>).reauth
      : undefined;
  if (!reauth || typeof reauth !== 'object') return { message: null, at: null };
  const record = reauth as Record<string, unknown>;
  const message = nonEmptyString(record.message);
  return {
    message:
      message && message.length > MAX_MESSAGE_LENGTH
        ? `${message.slice(0, MAX_MESSAGE_LENGTH - 1)}…`
        : message,
    at: nonEmptyString(record.at),
  };
}

function deadLoginsBehindBrokenAccounts(
  links: BrandMetaLinks,
  rowsById: ReadonlyMap<string, MetaConnectionRow>,
): MetaConnectionRow[] {
  const rowsByAccount = new Map<string, Array<MetaConnectionRow | undefined>>();
  for (const [platform, platformLinks] of Object.entries(links)) {
    for (const link of platformLinks) {
      const key = `${platform}:${link.externalAccountId ?? link.providerIntegrationId}`;
      const rows = rowsByAccount.get(key) ?? [];
      rows.push(rowsById.get(link.providerIntegrationId));
      rowsByAccount.set(key, rows);
    }
  }

  const dead = new Map<string, MetaConnectionRow>();
  for (const rows of rowsByAccount.values()) {
    // A link whose login row could not be read is unknown, not dead: never nag on a guess.
    const everyLinkDead = rows.every(
      (row) => row !== undefined && needsReconnectStatus(row.status),
    );
    if (!everyLinkDead) continue;
    for (const row of rows) if (row) dead.set(row.id, row);
  }
  return [...dead.values()];
}

/** The reconnect notice for a brand whose Facebook/Instagram account is reachable only through rejected logins. */
export function brandMetaReauthNotice(
  links: BrandMetaLinks,
  rowsById: ReadonlyMap<string, MetaConnectionRow>,
  viewerId: string | null,
): MetaReauthNotice | null {
  const dead = deadLoginsBehindBrokenAccounts(links, rowsById);
  if (dead.length === 0) return null;

  const details = dead.map((row) => metaReauthDetailOf(row.metadata));
  const latest = details.reduce((best, detail) => {
    if (!best.message && detail.message) return detail;
    if (detail.message && detail.at && (!best.at || detail.at > best.at)) return detail;
    return best;
  }, details[0]);

  return {
    message: latest.message,
    at: latest.at,
    ownedByViewer: viewerId !== null && dead.some((row) => row.userId === viewerId),
  };
}

/** Both problems at once; null when the brand's Meta logins are fine. */
export function brandMetaConnectionIssue(
  links: BrandMetaLinks,
  rowsById: ReadonlyMap<string, MetaConnectionRow>,
  viewerId: string | null,
): BrandMetaConnectionIssue | null {
  const reauth = brandMetaReauthNotice(links, rowsById, viewerId);
  const metadataById = new Map([...rowsById].map(([id, row]) => [id, row.metadata] as const));
  const publish = brandMetaPublishIssue(links.instagram, metadataById);
  return reauth || publish ? { reauth, publish } : null;
}
