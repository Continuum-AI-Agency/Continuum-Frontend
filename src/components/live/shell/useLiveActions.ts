'use client';

// What the shell does when someone presses an action inside a module (a row's action, an alert's
// action, an envelope's fix, a questionnaire answer). Renderers only announce intent (lane E's
// ArchetypeActionsProvider); the shell decides:
//   href    → navigate (locale-aware)
//   ask     → hand the prompt to Jaina in the docked conversation
//   execute → place the executable module of that catalog type on the canvas being viewed
//   op      → a Live op on this module: an op kind (`refresh`, `pin`, …) or a flat tool-op JSON
//   answer  → save it through the context route, then re-read the canvas

import {
  type LiveAction,
  type LiveModule,
  liveOpFromToolInput,
  liveOpKindSchema,
  liveToolOpInputSchema,
} from '@continuum/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import type { ArchetypeActions } from '@/components/live/archetypes/actions';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useRouter } from '@/i18n/navigation';
import { liveApi, useLiveOp, useRefreshLiveModule } from '@/lib/live/api';
import { liveQueryKeys } from '@/lib/live/cache';

/** Reads an `op` action's value: an op kind applied to the module, or a flat tool op. */
export function opFromAction(module: LiveModule, value: string) {
  const kind = liveOpKindSchema.safeParse(value);
  if (kind.success && kind.data !== 'place') {
    return liveOpFromToolInput({ op: kind.data, moduleId: module.id });
  }
  try {
    const parsed = liveToolOpInputSchema.safeParse(JSON.parse(value));
    if (!parsed.success) return { ok: false as const, error: 'unreadable op' };
    return liveOpFromToolInput({ moduleId: module.id, ...parsed.data });
  } catch {
    return { ok: false as const, error: 'unreadable op' };
  }
}

export function useLiveActions(params: {
  brandId: string;
  canvasId: string | null;
  onAsk: (prompt: string) => void;
}): ArchetypeActions {
  const { brandId, canvasId, onAsk } = params;
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const router = useRouter();
  const toast = useToastContext();
  const queryClient = useQueryClient();
  // mutate is stable across renders; the mutation objects are not.
  const sendOp = useLiveOp(brandId).mutate;
  const refreshModule = useRefreshLiveModule(brandId).mutate;

  return useMemo<ArchetypeActions>(() => {
    const failed = () => toast?.show({ title: t('live_module_failed'), variant: 'error' });
    return {
      onAction: (module: LiveModule, action: LiveAction) => {
        if (action.kind === 'href') {
          router.push(action.value);
          return;
        }
        if (action.kind === 'ask') {
          onAsk(action.value);
          return;
        }
        if (action.kind === 'execute') {
          sendOp(
            { canvasId, op: { op: 'place', module: { type: action.value } } },
            { onError: failed },
          );
          return;
        }
        const lifted = opFromAction(module, action.value);
        if (!lifted.ok) {
          failed();
          return;
        }
        if (lifted.op.op === 'refresh' && lifted.op.moduleId) {
          refreshModule(lifted.op.moduleId, { onError: failed });
          return;
        }
        sendOp({ canvasId, op: lifted.op }, { onError: failed });
      },
      onAnswer: (_module, answer) => {
        void liveApi
          .answerContext(
            brandId,
            answer.questionKey,
            answer.answer,
            locale.startsWith('es') ? 'es' : 'en',
          )
          .then(() => queryClient.invalidateQueries({ queryKey: liveQueryKeys.all(brandId) }))
          .catch(failed);
      },
    };
  }, [brandId, canvasId, locale, onAsk, queryClient, refreshModule, router, sendOp, t, toast]);
}
