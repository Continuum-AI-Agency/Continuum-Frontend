import { z } from 'zod';
import { organicPlatformSchema, publishPlatformSchema } from './publishing';

/**
 * The two account scopes of an Organic agent turn, kept apart end to end.
 *
 *   platformAccountIds — research context: the accounts whose posts and metrics the agent may
 *                        read. Never a destination, whatever a tool or the model asks.
 *   postingAccountIds  — reviewed destinations: per publishable network, the one account the
 *                        person chose to post to. `{}` means none chosen, and stays none: no
 *                        new post gets an account the person did not pick here.
 *
 * Ids are machine arguments only. Prompts and copy name an account by the label the interface
 * supplies (`accountLabels`), never by its id.
 */
export const organicAccountIdSchema = z.string().trim().min(1).max(128);

export const organicResearchAccountsSchema = z.partialRecord(
  organicPlatformSchema,
  organicAccountIdSchema,
);
export type OrganicResearchAccounts = z.infer<typeof organicResearchAccountsSchema>;

export const organicPostingAccountsSchema = z.partialRecord(
  publishPlatformSchema,
  organicAccountIdSchema,
);
export type OrganicPostingAccounts = z.infer<typeof organicPostingAccountsSchema>;

/** A short, single-line name the interface shows for an account (e.g. "@acme · Instagram"). */
export const organicAccountLabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((label) => !/[\p{Cc}]/u.test(label), 'An account label is one line of plain text');

export const organicAccountScopeSchema = z
  .object({
    platformAccountIds: organicResearchAccountsSchema,
    postingAccountIds: organicPostingAccountsSchema,
    accountLabels: z.record(organicAccountIdSchema, organicAccountLabelSchema).optional(),
  })
  .strict();
export type OrganicAccountScope = z.infer<typeof organicAccountScopeSchema>;

export const parseOrganicAccountScope = (value: unknown): OrganicAccountScope =>
  organicAccountScopeSchema.parse(value);

/**
 * Why a new destination was refused. The person reads a sentence chosen by the reason:
 *   missing      — no posting account is chosen for that network (absent or explicitly none).
 *   not_reviewed — the destination named is not the posting account the person chose
 *                  (a research account, another account, or another brand's).
 *   reconnect    — the chosen account is no longer an active, unexpired account of the brand.
 *   ambiguous    — the destination cannot be read as exactly one reviewed account
 *                  (e.g. a stored run that never recorded one).
 */
export const organicDestinationBlockReasonSchema = z.enum([
  'missing',
  'not_reviewed',
  'reconnect',
  'ambiguous',
]);
export type OrganicDestinationBlockReason = z.infer<typeof organicDestinationBlockReasonSchema>;
export const ORGANIC_DESTINATION_BLOCK_REASONS = organicDestinationBlockReasonSchema.options;

export type PostingAccountResolution =
  | { ok: true; accountId: string }
  | { ok: false; reason: OrganicDestinationBlockReason };

/**
 * The reviewed posting account for a network. When a destination is `stated` (a tool or the
 * model named one), it must be exactly that account; nothing is substituted for it.
 */
export function resolvePostingAccount(
  postingAccountIds: OrganicPostingAccounts,
  platform: string,
  stated?: string | null,
): PostingAccountResolution {
  const network = publishPlatformSchema.safeParse(platform.trim().toLowerCase());
  const chosen = network.success ? postingAccountIds[network.data] : undefined;
  if (!chosen) return { ok: false, reason: 'missing' };
  if (stated != null && stated.trim() !== chosen) return { ok: false, reason: 'not_reviewed' };
  return { ok: true, accountId: chosen };
}
