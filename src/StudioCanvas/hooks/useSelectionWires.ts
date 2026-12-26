import type { Connection, Node, OnConnect } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { type RefObject, useCallback } from 'react';
import { useToast } from '@/components/ui/ToastProvider';
import { useStudioStore } from '../stores/useStudioStore';
import { planSelectionWires } from '../utils/selectionWires';
import { WIRE_MESSAGES } from '../utils/wireValidation';

export function useSelectionWires(
  visible: Node[],
  single: OnConnect,
  reconnecting: RefObject<string | undefined>,
) {
  const t = useTranslations('studio');
  const { show } = useToast();
  const preview = useCallback(
    (primary: Connection) => {
      if (reconnecting.current) return null;
      // Only enumerate a selection when a wire reaches a compatible port.
      const selection = new Set(visible.filter((n) => n.selected && !n.hidden).map((n) => n.id));
      if (selection.size < 2) return null;
      const { nodes, edges } = useStudioStore.getState();
      return planSelectionWires(primary, nodes, edges, selection);
    },
    [visible, reconnecting],
  );
  const connect = useCallback<OnConnect>(
    (primary) => {
      const plan = preview(primary);
      if (!plan) return single(primary);
      if (!useStudioStore.getState().connectBatch(plan.connections)) return;
      show({
        title: t('wireSelectionCount', {
          count: plan.connections.length,
          skipped: plan.skipped.length,
        }),
        description: plan.skipped.length
          ? [...new Set(plan.skipped.map(({ code }) => t(WIRE_MESSAGES[code])))].join(' · ')
          : undefined,
        variant: 'success',
      });
    },
    [preview, single, show, t],
  );
  return { connect, preview };
}
