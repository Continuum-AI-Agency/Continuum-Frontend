'use client';
import { useTranslations } from 'next-intl';

// The rules tab: the list on the left, the rule being edited on the right.
//
// Two panes rather than a dialog because the list answers "what is my account
// sending right now", and that question stays worth seeing while you edit one
// of the answers.
//
// Decisions worth knowing before changing this file:
// - Even halves, not a fixed sidebar. The editor carries keyword chips, several
//   messages and a date range; a 26rem pane squeezed all of them to make room
//   for a list that did not need the width.
// - The tracked address is assembled here, not sent by the server: the code
//   identifies the link, the host it is served from is a property of the
//   browser's environment.
// - The editor is keyed on the rule, so opening a second rule remounts it
//   rather than carrying the first one's form state across.

import type { CommentTriggerRule } from '@continuum/contracts';
import React from 'react';
import { CommentDeliveryNotice, canAnyRuleDeliver } from './CommentDeliveryNotice';
import { CommentRuleForm } from './CommentRuleForm';
import { CommentRulesList } from './CommentRulesList';
import { emptyRuleForm, formToRule, type RuleFormValues, ruleToForm } from './ruleFormSchema';
import {
  useCommentRules,
  useDeleteCommentRule,
  useDisableAllCommentRules,
  useSaveCommentRule,
} from './useCommentRules';

/** Which rule the editor is showing: none, a new one, or an existing one. */
type Editing = { kind: 'none' } | { kind: 'new' } | { kind: 'existing'; rule: CommentTriggerRule };

export function CommentRulesWorkspace({
  brandId,
  instagramAccountId = null,
}: {
  brandId: string | null;
  instagramAccountId?: string | null;
}) {
  const uiText = useTranslations('organic');
  const { data, isLoading, error } = useCommentRules(brandId);
  const save = useSaveCommentRule(brandId);
  const remove = useDeleteCommentRule(brandId);
  const disableAll = useDisableAllCommentRules(brandId);

  const [editing, setEditing] = React.useState<Editing>({ kind: 'none' });
  const rules = data?.rules ?? [];
  const linkStats = data?.linkStats ?? [];

  const editedLinkUrl = React.useMemo(() => {
    if (editing.kind !== 'existing') return null;
    const linkId = editing.rule.trackedLinkId;
    if (linkId === null) return null;
    // The server hands out the finished address. Building it here from the API
    // base showed `localhost:4000` in development — the address nobody receives.
    return linkStats.find((entry) => entry.linkId === linkId)?.url ?? null;
  }, [editing, linkStats]);

  // A new object every render would reset the form on every keystroke, so the
  // defaults are memoised on what actually identifies the edit.
  const defaultValues = React.useMemo<RuleFormValues | null>(() => {
    if (editing.kind === 'new')
      return emptyRuleForm([
        uiText('sent_you_a_dm_4798705'),
        uiText('check_your_inbox_4ee2c02'),
        uiText('just_messaged_you_ae3ddc3'),
      ]);
    if (editing.kind === 'existing') return ruleToForm(editing.rule);
    return null;
  }, [editing, uiText]);

  const handleSubmit = React.useCallback(
    (values: RuleFormValues) => {
      if (brandId === null || editing.kind === 'none') return;
      const existing = editing.kind === 'existing' ? editing.rule : undefined;
      save.mutate(formToRule(values, { brandId, existing }), {
        onSuccess: () => setEditing({ kind: 'none' }),
      });
    },
    [brandId, editing, save],
  );

  const handleDelete = React.useCallback(() => {
    if (editing.kind !== 'existing') return;
    remove.mutate(editing.rule.id, { onSuccess: () => setEditing({ kind: 'none' }) });
  }, [editing, remove]);

  if (brandId === null) {
    return (
      <p className="px-4 py-8 text-center text-xs text-muted-foreground">
        {uiText('pick_a_brand_to_manage_its_comment_rules_5dcb0dc')}
      </p>
    );
  }

  return (
    <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col gap-2">
        {error ? (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {uiText('could_not_load_the_rules_refresh_to_try_again_57485ad')}
          </p>
        ) : null}
        <CommentDeliveryNotice delivery={data?.commentDelivery} />
        <CommentRulesList
          canDeliver={canAnyRuleDeliver(data?.commentDelivery)}
          rules={rules}
          linkStats={linkStats}
          selectedRuleId={editing.kind === 'existing' ? editing.rule.id : null}
          isLoading={isLoading}
          onCreate={() => setEditing({ kind: 'new' })}
          onEdit={(rule) => setEditing({ kind: 'existing', rule })}
          onDisableAll={() => disableAll.mutate()}
          isDisablingAll={disableAll.isPending}
        />
      </div>

      <div className="min-h-0 rounded-md border lg:h-full">
        {defaultValues ? (
          <CommentRuleForm
            key={editing.kind === 'existing' ? editing.rule.id : 'new'}
            defaultValues={defaultValues}
            isEditing={editing.kind === 'existing'}
            onSubmit={handleSubmit}
            onCancel={() => setEditing({ kind: 'none' })}
            onDelete={editing.kind === 'existing' ? handleDelete : undefined}
            isSaving={save.isPending || remove.isPending}
            trackedLinkUrl={editedLinkUrl}
            brandId={brandId}
            instagramAccountId={instagramAccountId}
          />
        ) : (
          <p className="flex h-full items-center justify-center px-4 py-8 text-center text-xs text-muted-foreground">
            {uiText('pick_a_rule_to_edit_it_or_create_a_new_one_bf10d56')}
          </p>
        )}
      </div>
    </div>
  );
}
