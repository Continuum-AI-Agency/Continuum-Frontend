// «Elegir cuentas» saves what the person changed and nothing else: the accounts they checked and
// the ones they unchecked, sent to POST /api/live/connections/assignments?brandId= (Backend
// App/live/connectionAssignments.ts), which checks each one and answers what it did and why it
// refused the rest. It used to send the whole list it drew to a replace-all, which deleted every
// link not on that list (also the ones it never drew) and, through RLS, silently kept a
// teammate's link it said it had removed.
//
// The schema mirrors the Backend route's response; it moves into @continuum/contracts with the
// next contracts sync.

import { z } from 'zod';
import { request } from '@/lib/api/http';

export const LIVE_CONNECTION_ASSIGNMENTS_PATH = '/api/live/connections/assignments';

export const assignmentRefusalCodes = [
  'assign_not_allowed',
  'account_not_found',
  'remove_not_allowed',
  'has_scheduled_posts',
  'twin_is_read',
  'link_hidden',
  'remove_failed',
] as const;

export const assignmentChangesSchema = z.object({
  added: z.array(z.string()),
  removed: z.array(z.string()),
  unchanged: z.array(z.string()),
  refused: z.array(
    z.object({
      integrationAccountId: z.string(),
      change: z.enum(['add', 'remove']),
      code: z.enum(assignmentRefusalCodes),
    }),
  ),
});

export type AssignmentChanges = z.infer<typeof assignmentChangesSchema>;
export type AssignmentRefusal = AssignmentChanges['refused'][number];
export type AssignmentChange = { add: string[]; remove: string[] };

/**
 * The adds and removes between what the dialog opened with and what is checked now. A row the
 * dialog lists once may stand for several links (one account reached through two of the
 * person's logins): checking it adds the row's own id, unchecking it removes every one of its
 * links the brand has. Rows the dialog does not hold a choice for are never in the change.
 */
export function assignmentChangeOf(
  assignedIds: readonly string[],
  selectedById: Readonly<Record<string, boolean>>,
  linksOfRow: ReadonlyMap<string, readonly string[]>,
): AssignmentChange {
  const assigned = new Set(assignedIds);
  const add: string[] = [];
  const remove: string[] = [];
  for (const [id, selected] of Object.entries(selectedById)) {
    const linked = (linksOfRow.get(id) ?? [id]).filter((linkId) => assigned.has(linkId));
    if (selected && linked.length === 0) add.push(id);
    if (!selected) remove.push(...linked);
  }
  return { add, remove: [...new Set(remove)] };
}

/**
 * What onboarding's «Quitar todo» asks to remove: the person's own accounts the brand links, through
 * every one of their logins. A teammate's link, which the assigner never lists, is never in it.
 */
export function ownLinkedIds(
  assignedIds: readonly string[],
  linksOfOwnRow: ReadonlyMap<string, readonly string[]>,
): string[] {
  const own = new Set([...linksOfOwnRow.values()].flat());
  return assignedIds.filter((id) => own.has(id));
}

export function hasAssignmentChange({ add, remove }: AssignmentChange): boolean {
  return add.length > 0 || remove.length > 0;
}

/** Sends the change; the Backend answers each account (added, removed, unchanged or refused). */
export async function saveAssignmentChanges(
  brandId: string,
  change: AssignmentChange,
): Promise<AssignmentChanges> {
  return request<AssignmentChanges>({
    path: `${LIVE_CONNECTION_ASSIGNMENTS_PATH}?brandId=${encodeURIComponent(brandId)}`,
    method: 'POST',
    body: change,
    schema: assignmentChangesSchema,
  });
}
