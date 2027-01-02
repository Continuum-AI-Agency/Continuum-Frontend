'use client';

// Who belongs to a collection, and at which role — manager, editor, commenter, viewer.
// The "Only members" switch (access = 'restricted') is withheld: several Library read
// paths do not honour a restriction yet, and the database refuses to set one
// (media.refuse_restricted_collection_access). Bring the switch back with the full fix.
// The database enforces roles (RLS + authorize_operation); this dialog only reads and relays.

import type { CollectionAccess, CollectionMember, CollectionRole } from '@continuum/contracts';
import { useTranslations as useUiTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Spinner, Trash2, UserLock } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/components/ui/toast-imperative';
import { type BrandRole, useBrandRole } from '@/lib/library/useBrandRole';
import { subscribeToRowBroadcasts } from '@/lib/supabase/realtime';
import { useMentionTargets } from '../detail/useMentionTargets';

const ROLE_LABEL_KEYS = {
  manager: 'collectionRoleManager',
  editor: 'collectionRoleEditor',
  commenter: 'collectionRoleCommenter',
  viewer: 'collectionRoleViewer',
} as const satisfies Record<CollectionRole, string>;
const ROLES = Object.keys(ROLE_LABEL_KEYS) as CollectionRole[];

type MembersState = {
  access: CollectionAccess;
  myRole: CollectionRole | null;
  members: CollectionMember[];
};

type Props = {
  brandId: string;
  collectionId: string;
  collectionName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

async function putMembers(body: Record<string, unknown>): Promise<void> {
  const response = await fetch('/api/library/collections/members', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? `HTTP ${response.status}`);
  }
}

function canManage(brandRole: BrandRole | null | undefined, myRole: CollectionRole | null) {
  return brandRole === 'owner' || brandRole === 'admin' || myRole === 'manager';
}

export function CollectionMembersDialog({
  brandId,
  collectionId,
  collectionName,
  open,
  onOpenChange,
}: Props) {
  const translateUi = useUiTranslations('library');
  const roleLabels = Object.fromEntries(
    ROLES.map((role) => [role, translateUi(ROLE_LABEL_KEYS[role])]),
  ) as Record<CollectionRole, string>;

  const brandRole = useBrandRole(brandId);
  const people = useMentionTargets(open ? brandId : null);
  const [state, setState] = useState<MembersState | null>(null);
  const [busy, setBusy] = useState(false);
  const [addUserId, setAddUserId] = useState('');
  const [addRole, setAddRole] = useState<CollectionRole>('editor');

  const load = useCallback(async () => {
    const response = await fetch(
      `/api/library/collections/members?collectionId=${encodeURIComponent(collectionId)}`,
    );
    if (!response.ok) {
      toast.error(
        translateUi('loading_members_failed_http_value0_db9aaece', {
          value0: String(response.status),
        }),
      );
      return;
    }
    setState((await response.json()) as MembersState);
  }, [collectionId, translateUi]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  // A manager in another tab adding or re-roling someone shows up here as it lands. The
  // brand's membership topic is a change signal (no row: a restricted collection's members
  // are not every member's to see), so any membership change in the brand re-reads the list.
  useEffect(() => {
    if (!open) return;
    return subscribeToRowBroadcasts({
      topic: `collection_members:${brandId}`,
      bindings: [{ event: '*', onRow: () => void load() }],
    });
  }, [open, brandId, load]);

  const change = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await putMembers({ collectionId, ...body });
      toast.success(done);
      await load();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const manage = state ? canManage(brandRole, state.myRole) : false;
  const labelFor = (userId: string) =>
    people?.find((person) => person.userId === userId)?.label ?? 'Member';
  const memberIds = new Set(state?.members.map((member) => member.userId));
  const addable = (people ?? []).filter((person) => !memberIds.has(person.userId));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="collection-members-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserLock className="size-4" /> {translateUi('members_of_935f85f3')} {collectionName}
          </DialogTitle>
          <DialogDescription>
            {translateUi('each_member_s_role_decides_what_the_930e1d39')}
          </DialogDescription>
        </DialogHeader>

        {!state ? (
          <div className="flex justify-center py-6">
            <Spinner className="size-4 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col gap-1.5" data-testid="collection-members-list">
              {state.members.length === 0 ? (
                <li className="text-xs text-muted-foreground">
                  {translateUi('no_members_yet_12dc83c5')}
                </li>
              ) : (
                state.members.map((member) => (
                  <li
                    key={member.userId}
                    data-member-id={member.userId}
                    className="flex items-center gap-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 truncate">{labelFor(member.userId)}</span>
                    <Select
                      value={member.role}
                      disabled={!manage || busy}
                      onValueChange={(next) =>
                        void change(
                          { userId: member.userId, role: next },
                          translateUi('collectionMemberRoleChanged', {
                            name: labelFor(member.userId),
                            role: roleLabels[next as CollectionRole],
                          }),
                        )
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        className="h-8 w-32 text-xs"
                        aria-label={translateUi('role_of_value0_60b791c1', {
                          value0: String(labelFor(member.userId)),
                        })}
                      >
                        <SelectValue items={roleLabels} />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLES.map((role) => (
                          <SelectItem key={role} value={role} className="text-xs">
                            {roleLabels[role]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {manage ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-8"
                        disabled={busy}
                        aria-label={translateUi('remove_value0_3028bf7d', {
                          value0: String(labelFor(member.userId)),
                        })}
                        onClick={() =>
                          void change(
                            { userId: member.userId, role: null },
                            translateUi('collectionMemberRemoved', {
                              name: labelFor(member.userId),
                            }),
                          )
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    ) : null}
                  </li>
                ))
              )}
            </ul>

            {manage ? (
              <div className="flex items-center gap-2">
                <Select value={addUserId} onValueChange={(next) => setAddUserId(String(next))}>
                  <SelectTrigger
                    size="sm"
                    className="h-8 flex-1 text-xs"
                    aria-label={translateUi('add_member_17108415')}
                  >
                    <SelectValue
                      placeholder={translateUi('add_a_teammate_d105caea')}
                      items={Object.fromEntries(addable.map((p) => [p.userId, p.label]))}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {addable.map((person) => (
                      <SelectItem key={person.userId} value={person.userId} className="text-xs">
                        {person.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={addRole}
                  onValueChange={(next) => setAddRole(next as CollectionRole)}
                >
                  <SelectTrigger
                    size="sm"
                    className="h-8 w-28 text-xs"
                    aria-label={translateUi('new_member_role_a2d0c7d4')}
                  >
                    <SelectValue items={roleLabels} />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((role) => (
                      <SelectItem key={role} value={role} className="text-xs">
                        {roleLabels[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  className="h-8"
                  disabled={!addUserId || busy}
                  onClick={() =>
                    void change(
                      { userId: addUserId, role: addRole },
                      translateUi('collectionMemberAdded', { name: labelFor(addUserId) }),
                    ).then(() => setAddUserId(''))
                  }
                >
                  {' '}
                  {translateUi('add_9fd728c6')}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {translateUi('only_a_brand_owner_admin_or_this_co_2619c701')}
              </p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
