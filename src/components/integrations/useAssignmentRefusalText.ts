'use client';

// The words for the accounts «Elegir cuentas» or «Quitar todo» did not change: each account and
// why, three at most, from the codes the Backend answers (App/live/connectionAssignments.ts).

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import type { AssignmentRefusal } from '@/lib/integrations/assignmentChanges';

export function useAssignmentRefusalText(): (
  refused: AssignmentRefusal[],
  nameOf: (integrationAccountId: string) => string | undefined,
) => { title: string; description: string } {
  const uiText = useTranslations('common');
  return useCallback(
    (
      refused: AssignmentRefusal[],
      nameOf: (integrationAccountId: string) => string | undefined,
    ) => {
      const lines = refused.slice(0, 3).map(({ integrationAccountId, code }) => {
        const v0 = nameOf(integrationAccountId) ?? uiText('assign_account_fallback');
        switch (code) {
          case 'assign_not_allowed':
            return uiText('assign_refused_add_not_allowed', { v0 });
          case 'account_not_found':
            return uiText('assign_refused_not_found', { v0 });
          case 'remove_not_allowed':
            return uiText('assign_refused_remove_not_allowed', { v0 });
          case 'has_scheduled_posts':
            return uiText('assign_refused_scheduled', { v0 });
          case 'twin_is_read':
            return uiText('assign_refused_twin_is_read', { v0 });
          case 'link_hidden':
            return uiText('assign_refused_link_hidden', { v0 });
          default: // 'remove_failed'
            return uiText('assign_refused_remove_failed', { v0 });
        }
      });
      if (refused.length > 3)
        lines.push(uiText('assign_refused_more', { v0: String(refused.length - 3) }));
      return { title: uiText('assign_refused_title'), description: lines.join(' ') };
    },
    [uiText],
  );
}
