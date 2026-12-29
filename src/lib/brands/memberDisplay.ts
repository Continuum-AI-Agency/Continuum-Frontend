import type { BrandMemberRow } from '@/lib/brands/members';

const NO_EMAIL_ON_FILE = 'No email on file';

export function formatMemberEmail(email: string | null): string {
  return email ?? NO_EMAIL_ON_FILE;
}

export function getMemberDisplayName(
  members: BrandMemberRow[],
  userId: string | null | undefined,
): string {
  if (!userId) return 'a teammate';
  const member = members.find((m) => m.id === userId);
  if (!member) return 'a former member';
  if (!member.email) return NO_EMAIL_ON_FILE;
  const handle = member.email.split('@')[0];
  return handle || member.email;
}

const ROLE_LABEL_KEY = {
  owner: 'roleOwner',
  admin: 'roleAdmin',
  operator: 'roleOperator',
  editor: 'roleOperator',
  viewer: 'roleViewer',
} as const;

/** The `settings` message key for a brand role; `editor` is the legacy operator alias. */
export function roleLabelKey(
  role: string,
): (typeof ROLE_LABEL_KEY)[keyof typeof ROLE_LABEL_KEY] | 'roleUnknown' {
  return Object.hasOwn(ROLE_LABEL_KEY, role)
    ? ROLE_LABEL_KEY[role as keyof typeof ROLE_LABEL_KEY]
    : 'roleUnknown';
}
